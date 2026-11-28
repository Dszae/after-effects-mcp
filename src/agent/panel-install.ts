/**
 * Installs the AE Agent panel (panel/AE Agent.jsx) into each After Effects version's per-user
 * "ScriptUI Panels" folder, which needs no admin rights. Run with `npm run install-panel`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { panelJobsDir } from './panel-job.js';
import { SIGN_IN_ENGINES, locateCli, type SignInEngine } from './engines.js';
import { installConfigFile } from './engine-process.js';

export const PANEL_FILE = 'AE Agent.jsx';
const NON_ASCII = /[^\x20-\x7e]/;

/** ExtendScript string literal that is plain ASCII, so AE reads it the same in any file encoding. */
function esString(value: string): string {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

export function renderPanel(template: string, values: { nodePath: string; runnerPath: string; jobsDir: string }): string {
  const replacements: Record<string, string> = {
    '"__NODE_PATH__"': values.nodePath,
    '"__RUNNER_PATH__"': values.runnerPath,
    '"__JOBS_DIR__"': values.jobsDir.replace(/\\/g, '/')
  };
  let out = template;
  for (const [placeholder, value] of Object.entries(replacements)) {
    if (!out.includes(placeholder)) throw new Error(`Panel template is missing ${placeholder}`);
    out = out.replace(placeholder, () => esString(value));
  }
  return out;
}

/** Windows 8.3 short name (plain ASCII), or null if the volume has none. */
export function windowsShortPath(p: string): string | null {
  const res = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${p}") do @echo %~sI"`], {
    encoding: 'utf8',
    windowsHide: true,
    windowsVerbatimArguments: true,
    stdio: ['ignore', 'pipe', 'ignore']
  });
  const out = res.status === 0 ? res.stdout.trim() : '';
  return out || null;
}

/**
 * A path the panel can put on system.callSystem's command line. On Windows that line loses non-ASCII
 * characters and treats backslashes as escapes, so use the short name and forward slashes.
 */
export function toCommandPath(p: string, platform = process.platform, shortPath = windowsShortPath): string {
  if (platform === 'win32') {
    const usable = NON_ASCII.test(p) ? shortPath(p) : p;
    if (!usable || NON_ASCII.test(usable) || usable.includes('"')) {
      throw new Error(
        `After Effects cannot start programs from a path with non-English characters, and Windows has no short name for:\n  ${p}\n` +
          'Move it to a folder with a plain English path (for example C:\\after-effects-mcp) and run this again.'
      );
    }
    return usable.replace(/\\/g, '/');
  }
  if (/["\\$`]/.test(p)) {
    throw new Error(`After Effects cannot pass this path to the shell because it contains " \\ $ or \`:\n  ${p}`);
  }
  return p;
}

/** The per-user ScriptUI Panels folder of every After Effects version that has been opened at least once. */
export function panelFolders(platform = process.platform, home = os.homedir(), appData = process.env.APPDATA): string[] {
  const base =
    platform === 'win32'
      ? appData && path.join(appData, 'Adobe', 'After Effects')
      : platform === 'darwin'
        ? path.join(home, 'Library', 'Preferences', 'Adobe', 'After Effects')
        : undefined;
  if (!base || !fs.existsSync(base)) return [];
  return fs
    .readdirSync(base, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d+\.\d+$/.test(d.name))
    .map(d => path.join(base, d.name, 'Scripts', 'ScriptUI Panels'));
}

/** Which sign-in apps the panel can start, as found from this terminal: path, or why not. */
export function findSignInApps(env: NodeJS.ProcessEnv = process.env): Record<SignInEngine, string> {
  const found = {} as Record<SignInEngine, string>;
  for (const engine of SIGN_IN_ENGINES) {
    try {
      const launch = locateCli(engine, env);
      found[engine] = launch ? [launch.command, ...launch.prefixArgs].join(' ') : 'not found';
    } catch (err: any) {
      found[engine] = err.message;
    }
  }
  return found;
}

export function installPanel(): { files: string[]; apps: Record<SignInEngine, string> } {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const runner = path.join(repo, 'dist', 'agent', 'panel-cli.js');
  if (!fs.existsSync(runner)) throw new Error('dist/agent/panel-cli.js is missing. Run "npm run build" first.');

  const folders = panelFolders();
  if (folders.length === 0) {
    throw new Error('No After Effects settings folder found. Open After Effects once, quit it, then run this again.');
  }

  const jobsDir = panelJobsDir();
  fs.mkdirSync(jobsDir, { recursive: true });
  // After Effects started from the Start menu or Dock gets a shorter PATH than this terminal,
  // so remember this one for finding claude / codex / agy and the Node they need.
  fs.writeFileSync(installConfigFile(), JSON.stringify({ path: process.env.PATH ?? process.env.Path ?? '' }, null, 2));
  const panel = renderPanel(fs.readFileSync(path.join(repo, 'panel', PANEL_FILE), 'utf8'), {
    nodePath: toCommandPath(process.execPath),
    runnerPath: toCommandPath(runner),
    jobsDir
  });

  const files = folders.map(folder => {
    fs.mkdirSync(folder, { recursive: true });
    const target = path.join(folder, PANEL_FILE);
    fs.writeFileSync(target, panel);
    return target;
  });
  return { files, apps: findSignInApps() };
}
