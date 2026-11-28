import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { IAEBridge, ExecuteOptions, RenderOptions } from './bridge-interface.js';
import { AEDetector } from './detector.js';
import { withoutAgentSessionEnv } from './session-env.js';
import { wrapExtendScript } from '../extendscript/polyfills.js';
import { ScriptExecutionResult, AESystemStatus } from '../types/index.js';

const RUNNING_CHECK_TTL_MS = 15000;
const DEFAULT_TIMEOUT_MS = 30000;
const COLD_START_TIMEOUT_MS = 180000;

export type RenderResult = {
  success: boolean;
  outputPath: string;
  totalFramesRendered?: number;
  logs: string[];
};

export class CLIBridge implements IAEBridge {
  public readonly mode = 'cli';
  private appPath: string;
  private aerenderPath: string;
  private appPathPinned: boolean;
  private tempDir: string;
  private spawnFn: typeof spawn;
  private queue: Promise<unknown> = Promise.resolve();
  private runningCheck: { at: number; isRunning: boolean; pid: number | null } | null = null;
  private pidPaths = new Map<number, string | null>();

  constructor(options: { appPath?: string; aerenderPath?: string; tempDir?: string; spawnFn?: typeof spawn } = {}) {
    const installed = AEDetector.getInstalledVersions();
    this.appPathPinned = !!options.appPath;
    this.appPath = options.appPath || (installed.length > 0 ? installed[0].appPath : '');
    this.aerenderPath = options.aerenderPath || (installed.length > 0 ? installed[0].aerenderPath : '');
    this.tempDir = options.tempDir || path.join(os.tmpdir(), 'ae-mcp');
    this.spawnFn = options.spawnFn || spawn;

    if (!fs.existsSync(this.tempDir)) {
      try {
        fs.mkdirSync(this.tempDir, { recursive: true });
      } catch {
        // ignore
      }
    }
  }

  public async isReady(): Promise<boolean> {
    return fs.existsSync(this.appPath);
  }

  public async getStatus(): Promise<AESystemStatus> {
    return AEDetector.getFullStatus('cli', this.appPath);
  }

  public executeScript<T = any>(code: string, options: ExecuteOptions = {}): Promise<ScriptExecutionResult<T>> {
    // AE runs scripts one at a time; serialising here keeps results in the order the AI sent them.
    const run = this.queue.then(() => this.runScript<T>(code, options));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async runScript<T>(code: string, options: ExecuteOptions): Promise<ScriptExecutionResult<T>> {
    const target = this.resolveTarget();
    if (!target.appPath || !fs.existsSync(target.appPath)) {
      return {
        success: false,
        error: {
          message: target.appPath
            ? `After Effects executable not found at: ${target.appPath}`
            : 'After Effects not found. Install it or set AE_APP_PATH to AfterFX.exe (Windows) or the After Effects .app (macOS).'
        },
        bridge: 'cli'
      };
    }

    const startTime = Date.now();
    const reqId = crypto.randomUUID();
    const scriptPath = path.join(this.tempDir, `ae_exec_${reqId}.jsx`);
    const outputPath = path.join(this.tempDir, `ae_resp_${reqId}.json`);
    const cancelPath = path.join(this.tempDir, `ae_cancel_${reqId}`);
    // A cold start has to boot AE before the script runs.
    const timeoutMs = options.timeoutMs || (target.isRunning ? DEFAULT_TIMEOUT_MS : COLD_START_TIMEOUT_MS);
    let timedOut = false;

    const wrappedScript = wrapExtendScript(code, {
      undoGroupName: options.undoName,
      outputPath: outputPath.replace(/\\/g, '/'),
      cancelPath: cancelPath.replace(/\\/g, '/'),
      scriptPath: scriptPath.replace(/\\/g, '/')
    });

    try {
      fs.writeFileSync(scriptPath, wrappedScript, 'utf8');

      let spawnError: Error | null = null;
      const child = this.launch(target.appPath, scriptPath);
      child.on?.('error', (err: Error) => {
        spawnError = err;
      });
      child.unref?.();

      const result = await this.waitForOutputFile(outputPath, timeoutMs, () => spawnError);
      const executionTimeMs = Date.now() - startTime;

      if (result.timedOut) {
        timedOut = true;
        this.runningCheck = null;
        // AE may still pick the script up later; the marker makes it exit without touching the project.
        try {
          fs.writeFileSync(cancelPath, '');
        } catch {
          // ignore
        }
        return { success: false, error: { message: this.timeoutMessage(timeoutMs, target.appPath) }, executionTimeMs, bridge: 'cli' };
      }

      if (!result.success) {
        return { success: false, error: result.error, executionTimeMs, bridge: 'cli' };
      }

      return { success: true, data: result.data as T, executionTimeMs, bridge: 'cli' };
    } catch (err: any) {
      return {
        success: false,
        error: { message: err?.message || String(err) },
        executionTimeMs: Date.now() - startTime,
        bridge: 'cli'
      };
    } finally {
      try {
        // On timeout the script stays so AE can read it, see the cancel marker and clean up after itself.
        if (!timedOut && fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      } catch {
        // ignore cleanup errors
      }
    }
  }

  /** Picks the AE executable to talk to. With several versions installed, prefers the one already open. */
  private resolveTarget(): { appPath: string; isRunning: boolean } {
    if (!this.runningCheck || Date.now() - this.runningCheck.at > RUNNING_CHECK_TTL_MS) {
      this.runningCheck = { at: Date.now(), ...AEDetector.isAppRunning() };
    }
    const { isRunning, pid } = this.runningCheck;
    let appPath = this.appPath;
    if (isRunning && pid && !this.appPathPinned) {
      if (!this.pidPaths.has(pid)) this.pidPaths.set(pid, AEDetector.getProcessPath(pid));
      appPath = this.pidPaths.get(pid) || appPath;
    }
    return { appPath, isRunning };
  }

  private launch(appPath: string, scriptPath: string) {
    if (process.platform === 'darwin') {
      const appName = path.basename(appPath, '.app').replace(/["\\]/g, '\\$&');
      const file = scriptPath.replace(/["\\]/g, '\\$&');
      return this.spawnFn('osascript', ['-e', `tell application "${appName}" to DoScriptFile "${file}"`], {
        detached: true,
        stdio: 'ignore'
      });
    }
    return this.spawnFn(appPath, ['-r', scriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: withoutAgentSessionEnv(process.env) // this may start After Effects itself
    });
  }

  private timeoutMessage(timeoutMs: number, appPath: string): string {
    const version = AEDetector.getInstalledVersions().find(v => v.appPath === appPath);
    const fileAccess = version ? AEDetector.getScriptingFileAccess(version.year) : null;
    const pref = 'Preferences > Scripting & Expressions > "Allow Scripts to Write Files and Access Network"';
    const cause =
      fileAccess === false
        ? `Scripting file access appears to be OFF. Enable ${pref} in After Effects.`
        : `Check that After Effects is open and not showing a dialog or rendering, and that ${pref} is enabled.`;
    return `After Effects did not respond within ${Math.round(timeoutMs / 1000)}s. ${cause} The pending command was cancelled so it will not run later.`;
  }

  public async render(options: RenderOptions): Promise<RenderResult> {
    if (!this.aerenderPath || !fs.existsSync(this.aerenderPath)) {
      throw new Error(
        `aerender not found${this.aerenderPath ? ` at: ${this.aerenderPath}` : ''}. Set AE_AERENDER_PATH to aerender.exe (Windows) or aerender (macOS).`
      );
    }
    if (!options.projectPath) {
      throw new Error('aerender needs a saved project file (projectPath).');
    }

    const args: string[] = ['-project', options.projectPath, '-comp', options.compName, '-output', options.outputPath];
    if (options.startFrame !== undefined) args.push('-s', options.startFrame.toString());
    if (options.endFrame !== undefined) args.push('-e', options.endFrame.toString());
    if (options.renderSettingsTemplate) args.push('-RStemplate', options.renderSettingsTemplate);
    if (options.outputModuleTemplate) args.push('-OMtemplate', options.outputModuleTemplate);

    const startTime = Date.now();
    const logs: string[] = [];
    const errors: string[] = [];
    let framesRendered = 0;
    let totalFrames = 0;
    let fps = 0;
    let outputPath = options.outputPath;
    let pending = '';

    const handleLine = (line: string) => {
      logs.push(line);
      // aerender exits 0 even on syntax and write errors, so failures have to be read from the log.
      if (/\bERROR\b|error:|unexpected error|Error Code:/.test(line)) errors.push(line.replace(/^PROGRESS:\s*/, ''));

      const out = line.match(/Output To:\s*(.+)$/);
      if (out) outputPath = out[1].trim();
      const rate = line.match(/Frame Rate:\s*([\d.]+)/);
      if (rate) fps = Math.round(parseFloat(rate[1]));
      const duration = line.match(/Duration:\s*([\d:;]+)\s*$/);
      if (duration) totalFrames = timecodeToFrames(duration[1], fps);

      // e.g. "PROGRESS:  0:00:00:04 (5): 0 Seconds"
      const frame = line.match(/PROGRESS:\s+[\d:;]+\s+\((\d+)\):/);
      if (frame) {
        framesRendered = parseInt(frame[1], 10);
        const total = Math.max(totalFrames, framesRendered);
        options.onProgress?.({
          frame: framesRendered,
          totalFrames: total,
          percentage: Math.round((framesRendered / total) * 100),
          elapsedSeconds: Math.round((Date.now() - startTime) / 1000),
          status: framesRendered === total ? 'finished' : 'rendering',
          logLine: line
        });
      }
    };

    return new Promise((resolve, reject) => {
      const child = this.spawnFn(this.aerenderPath, args, { windowsHide: true });

      child.stdout.on('data', (chunk: Buffer) => {
        const lines = (pending + chunk.toString()).split(/\r?\n/);
        pending = lines.pop() || '';
        lines.filter(Boolean).forEach(handleLine);
      });

      child.stderr.on('data', (chunk: Buffer) => {
        logs.push(`[STDERR] ${chunk.toString().trim()}`);
      });

      child.on('error', reject);

      child.on('close', code => {
        if (pending) handleLine(pending);
        if (code !== 0 || errors.length > 0) {
          const detail = errors.length > 0 ? errors.join('\n') : logs.slice(-10).join('\n');
          reject(new Error(`aerender failed${code ? ` (exit code ${code})` : ''}:\n${detail}`));
          return;
        }
        resolve({
          success: true,
          outputPath,
          totalFramesRendered: framesRendered,
          // A long render logs one line per frame; keep the reply small.
          logs: logs.slice(-15)
        });
      });
    });
  }

  private async waitForOutputFile(
    outputPath: string,
    timeoutMs: number,
    getSpawnError: () => Error | null
  ): Promise<{ success: boolean; timedOut?: boolean; data?: any; error?: any }> {
    const pollIntervalMs = 100;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const spawnError = getSpawnError();
      if (spawnError) {
        return { success: false, error: { message: `Could not start After Effects: ${spawnError.message}` } };
      }
      if (fs.existsSync(outputPath)) {
        try {
          const content = fs.readFileSync(outputPath, 'utf8');
          if (content && content.trim().length > 0) {
            const parsed = JSON.parse(content);
            return parsed.success ? { success: true, data: parsed.data } : { success: false, error: parsed.error };
          }
        } catch {
          // File might still be writing; wait for next tick
        }
      }
      await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
    }

    return { success: false, timedOut: true };
  }
}

/** "H:MM:SS:FF" (or a plain frame count) to frames. aerender prints its duration this way. */
export function timecodeToFrames(timecode: string, fps: number): number {
  const parts = timecode.split(/[:;]/).map(n => parseInt(n, 10) || 0);
  if (parts.length === 1) return parts[0];
  while (parts.length < 4) parts.unshift(0);
  const [h, m, s, f] = parts;
  return ((h * 60 + m) * 60 + s) * (fps || 30) + f;
}
