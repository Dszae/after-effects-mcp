import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { IAEBridge, ExecuteOptions, RenderOptions } from './bridge-interface.js';
import { AEDetector } from './detector.js';
import { wrapExtendScript } from '../extendscript/polyfills.js';
import { ScriptExecutionResult, AESystemStatus } from '../types/index.js';

export class CLIBridge implements IAEBridge {
  public readonly mode = 'cli';
  private appPath: string;
  private aerenderPath: string;
  private tempDir: string;
  private spawnFn: typeof spawn;

  constructor(options: { appPath?: string; aerenderPath?: string; tempDir?: string; spawnFn?: typeof spawn } = {}) {
    const installed = AEDetector.getInstalledVersions();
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
    return AEDetector.getFullStatus('cli');
  }

  public async executeScript<T = any>(code: string, options: ExecuteOptions = {}): Promise<ScriptExecutionResult<T>> {
    if (!this.appPath || !fs.existsSync(this.appPath)) {
      return {
        success: false,
        error: { message: `After Effects executable not found at: ${this.appPath}` },
        bridge: 'cli'
      };
    }

    const startTime = Date.now();
    const reqId = crypto.randomUUID();
    const scriptPath = path.join(this.tempDir, `ae_exec_${reqId}.jsx`);
    const outputPath = path.join(this.tempDir, `ae_resp_${reqId}.json`);
    const timeoutMs = options.timeoutMs || 30000;

    const wrappedScript = wrapExtendScript(code, {
      undoGroupName: options.undoName,
      outputPath: outputPath.replace(/\\/g, '/')
    });

    try {
      fs.writeFileSync(scriptPath, wrappedScript, 'utf8');

      // Execute via AfterFX.exe -r
      const child = this.spawnFn(this.appPath, ['-r', scriptPath], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();

      // Poll for output file
      const result = await this.waitForOutputFile(outputPath, timeoutMs);
      const executionTimeMs = Date.now() - startTime;

      if (!result.success) {
        return {
          success: false,
          error: result.error,
          executionTimeMs,
          bridge: 'cli'
        };
      }

      return {
        success: true,
        data: result.data as T,
        executionTimeMs,
        bridge: 'cli'
      };
    } catch (err: any) {
      return {
        success: false,
        error: { message: err?.message || String(err) },
        executionTimeMs: Date.now() - startTime,
        bridge: 'cli'
      };
    } finally {
      // Cleanup temp files
      try {
        if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      } catch {
        // ignore cleanup errors
      }
    }
  }

  public async render(options: RenderOptions): Promise<{ success: boolean; outputPath: string; totalFramesRendered?: number; logs: string[] }> {
    if (!this.aerenderPath || !fs.existsSync(this.aerenderPath)) {
      throw new Error(`aerender.exe not found at: ${this.aerenderPath}`);
    }

    const args: string[] = [];
    if (options.projectPath) {
      args.push('-project', options.projectPath);
    }
    args.push('-comp', options.compName);
    args.push('-output', options.outputPath);

    if (options.startFrame !== undefined) args.push('-s', options.startFrame.toString());
    if (options.endFrame !== undefined) args.push('-e', options.endFrame.toString());
    if (options.renderSettingsTemplate) args.push('-RSTemplate', options.renderSettingsTemplate);
    if (options.outputModuleTemplate) args.push('-OMTemplate', options.outputModuleTemplate);

    const logs: string[] = [];
    let framesRendered = 0;

    return new Promise((resolve, reject) => {
      const child = this.spawnFn(this.aerenderPath, args);

      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        const lines = text.split(/\r?\n/).filter(Boolean);
        for (const line of lines) {
          logs.push(line);
          const frameMatch = line.match(/Frame (\d+) of (\d+)/i) || line.match(/PROGRESS:.*\((\d+)\/(\d+)\)/i);
          if (frameMatch) {
            const current = parseInt(frameMatch[1], 10);
            const total = parseInt(frameMatch[2], 10);
            framesRendered = current;
            options.onProgress?.({
              frame: current,
              totalFrames: total,
              percentage: total > 0 ? Math.round((current / total) * 100) : 0,
              elapsedSeconds: 0,
              status: current === total ? 'finished' : 'rendering',
              logLine: line
            });
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        logs.push(`[STDERR] ${chunk.toString()}`);
      });

      child.on('error', reject);

      child.on('close', code => {
        if (code === 0) {
          resolve({
            success: true,
            outputPath: options.outputPath,
            totalFramesRendered: framesRendered,
            logs
          });
        } else {
          reject(new Error(`aerender exited with code ${code}. Logs:\n${logs.slice(-10).join('\n')}`));
        }
      });
    });
  }

  private async waitForOutputFile(outputPath: string, timeoutMs: number): Promise<{ success: boolean; data?: any; error?: any }> {
    const pollIntervalMs = 150;
    const maxRetries = Math.ceil(timeoutMs / pollIntervalMs);

    for (let i = 0; i < maxRetries; i++) {
      if (fs.existsSync(outputPath)) {
        try {
          const content = fs.readFileSync(outputPath, 'utf8');
          if (content && content.trim().length > 0) {
            const parsed = JSON.parse(content);
            if (parsed.success) {
              return { success: true, data: parsed.data };
            } else {
              return { success: false, error: parsed.error };
            }
          }
        } catch {
          // File might still be writing; wait for next tick
        }
      }
      await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
    }

    return {
      success: false,
      error: { message: `Execution timed out waiting for After Effects response (${timeoutMs}ms)` }
    };
  }
}
