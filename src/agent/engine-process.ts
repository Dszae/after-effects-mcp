/** Finding and running the agent CLIs (Claude Code, Codex, Antigravity) without a shell. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { withoutAgentSessionEnv } from '../bridge/session-env.js';

export interface Launch {
  command: string;
  prefixArgs: string[];
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Looks a command up like a shell would, in PATH and then in the extra folders. */
export function findExecutable(name: string, searchPath: string, extraDirs: string[] = [], platform = process.platform): string | null {
  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  const dirs = [...searchPath.split(platform === 'win32' ? ';' : ':'), ...extraDirs].filter(Boolean);
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      if (isFile(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * npm installs Windows commands as .cmd shims around a JS file. Starting a .cmd needs cmd.exe, which would
 * re-parse our arguments, so run the JS file with Node instead.
 */
export function resolveLaunch(file: string): Launch {
  if (!/\.(cmd|bat)$/i.test(file)) return { command: file, prefixArgs: [] };
  const shim = fs.readFileSync(file, 'utf8');
  const match = shim.match(/"%~?dp0%?\\([^"]+\.[cm]?js)"\s+%\*/i);
  const script = match && path.join(path.dirname(file), ...match[1].split('\\'));
  if (!script || !isFile(script)) {
    throw new Error(`${file} is not a standard npm launcher, so it can't be started safely. Reinstall it with npm.`);
  }
  return { command: process.execPath, prefixArgs: [script] };
}

/** PATH from the terminal that ran `npm run install-panel`: apps started from the Dock or Start menu get a shorter one. */
export function augmentedEnv(installPath: string | undefined, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = withoutAgentSessionEnv(base);
  // Windows spells it "Path"; adding a second "PATH" key would leave which one wins undefined.
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
  if (installPath) env[key] = [installPath, env[key]].filter(Boolean).join(path.delimiter);
  return env;
}

export function installConfigFile(): string {
  return path.join(os.homedir(), '.ae-agent', 'config.json');
}

export function readInstallPath(configFile = installConfigFile()): string | undefined {
  try {
    return JSON.parse(fs.readFileSync(configFile, 'utf8')).path;
  } catch {
    return undefined;
  }
}

/** Ends the CLI and everything it started (its MCP server, Codex's native binary). */
export function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM'); // started detached, so it leads its own process group
    } catch {
      child.kill('SIGTERM');
    }
  }
}

export interface RunningCli {
  child: ChildProcess;
  /** Resolves with the exit code once the process has exited and all its output has been read. */
  exited: Promise<number | null>;
  stderrTail(): string;
}

/** Starts a CLI, feeds it `input`, and hands each stdout line to `onLine`. */
export function startCli(
  launch: Launch,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input?: string; onLine: (line: string) => void }
): RunningCli {
  const child = spawn(launch.command, [...launch.prefixArgs, ...args], {
    cwd: options.cwd,
    env: options.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32'
  });
  let stderr = '';
  child.stderr!.on('data', chunk => {
    stderr = (stderr + chunk).slice(-4000);
  });
  child.stdin!.on('error', () => undefined); // the CLI may exit before reading its input
  if (options.input !== undefined) child.stdin!.end(options.input);

  const lines = readline.createInterface({ input: child.stdout! });
  lines.on('line', line => {
    if (line.trim()) options.onLine(line);
  });
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    // 'close' fires after stdout has been fully read.
    child.on('close', code => resolve(code));
  });
  return { child, exited, stderrTail: () => stderr.trim().split('\n').slice(-6).join('\n') };
}
