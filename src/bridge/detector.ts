import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { AESystemStatus } from '../types/index.js';

export interface InstalledAEVersion {
  versionName: string;
  year: number;
  appPath: string;
  aerenderPath: string;
}

export class AEDetector {
  public static execSyncFn: typeof execSync = execSync;

  public static getInstalledVersions(): InstalledAEVersion[] {
    const versions: InstalledAEVersion[] = [];
    const isWindows = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    if (isWindows) {
      const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
      const adobeDir = path.join(programFiles, 'Adobe');

      if (fs.existsSync(adobeDir)) {
        try {
          const entries = fs.readdirSync(adobeDir);
          for (const entry of entries) {
            if (entry.includes('After Effects')) {
              const yearMatch = entry.match(/20\d{2}/);
              const year = yearMatch ? parseInt(yearMatch[0], 10) : 2024;
              const supportFiles = path.join(adobeDir, entry, 'Support Files');
              const appPath = path.join(supportFiles, 'AfterFX.exe');
              const aerenderPath = path.join(supportFiles, 'aerender.exe');

              if (fs.existsSync(appPath)) {
                versions.push({
                  versionName: entry,
                  year,
                  appPath,
                  aerenderPath: fs.existsSync(aerenderPath) ? aerenderPath : ''
                });
              }
            }
          }
        } catch {
          // ignore permission or directory read errors
        }
      }
    } else if (isMac) {
      const appsDir = '/Applications';
      if (fs.existsSync(appsDir)) {
        try {
          const entries = fs.readdirSync(appsDir);
          for (const entry of entries) {
            if (entry.includes('Adobe After Effects')) {
              const yearMatch = entry.match(/20\d{2}/);
              const year = yearMatch ? parseInt(yearMatch[0], 10) : 2024;
              const appFolder = path.join(appsDir, entry);
              const appPath = path.join(appFolder, `${entry}.app`);
              const aerenderPath = path.join(appFolder, 'aerender');

              if (fs.existsSync(appPath)) {
                versions.push({
                  versionName: entry,
                  year,
                  appPath,
                  aerenderPath: fs.existsSync(aerenderPath) ? aerenderPath : ''
                });
              }
            }
          }
        } catch {
          // ignore
        }
      }
    }

    // Sort descending by year
    return versions.sort((a, b) => b.year - a.year);
  }

  public static isAppRunning(): { isRunning: boolean; pid: number | null } {
    try {
      if (process.platform === 'win32') {
        // windowsHide: a console-less caller (the AE panel's agent) would otherwise flash a window.
        const output = this.execSyncFn('tasklist /FI "IMAGENAME eq AfterFX.exe" /FO CSV /NH', {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        });
        if (output && output.toLowerCase().includes('afterfx.exe')) {
          const match = output.match(/"AfterFX\.exe","(\d+)"/i);
          const pid = match ? parseInt(match[1], 10) : null;
          return { isRunning: true, pid };
        }
      } else if (process.platform === 'darwin') {
        // The main binary lives at ".../Adobe After Effects 20XX.app/Contents/MacOS/After Effects".
        const output = this.execSyncFn('pgrep -f "Adobe After Effects.*\\.app/Contents/MacOS/"', {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        }).trim();
        if (output) {
          const pid = parseInt(output.split('\n')[0], 10);
          return { isRunning: true, pid };
        }
      }
    } catch {
      // Process not running
    }
    return { isRunning: false, pid: null };
  }

  /** Path of the running AE executable (AfterFX.exe on Windows, the .app bundle on macOS). */
  public static getProcessPath(pid: number): string | null {
    try {
      if (process.platform === 'win32') {
        const out = this.execSyncFn(`powershell -NoProfile -NonInteractive -Command "(Get-Process -Id ${pid}).Path"`, {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          windowsHide: true
        }).trim();
        return out || null;
      }
      if (process.platform === 'darwin') {
        const out = this.execSyncFn(`ps -p ${pid} -o comm=`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        const bundle = out.match(/^(.*?\.app)\//);
        return bundle ? bundle[1] : null;
      }
    } catch {
      // process exited or lookup not permitted
    }
    return null;
  }

  /**
   * Reads AE's saved preferences for "Allow Scripts to Write Files and Access Network", which the CLI bridge needs.
   * Returns null when the prefs file can't be found. AE only writes prefs on quit, so a fresh change may not show yet.
   */
  public static getScriptingFileAccess(year: number): boolean | null {
    const base =
      process.platform === 'win32'
        ? path.join(process.env['APPDATA'] || path.join(os.homedir(), 'AppData', 'Roaming'), 'Adobe', 'After Effects')
        : path.join(os.homedir(), 'Library', 'Preferences', 'Adobe', 'After Effects');
    try {
      // Versions match the year from AE 2022 (22) on; before that AE 2021 was 18, 2020 was 17...
      const major = String(year >= 2022 ? year - 2000 : year - 2003);
      const dirs = fs
        .readdirSync(base)
        .filter(d => d.split('.')[0] === major)
        .sort((a, b) => parseFloat(b) - parseFloat(a));
      for (const dir of dirs) {
        const prefs = path.join(base, dir, `Adobe After Effects ${dir} Prefs.txt`);
        if (fs.existsSync(prefs)) {
          return /"Pref_SCRIPTING_FILE_NETWORK_SECURITY"\s*=\s*"?0*1"?/.test(fs.readFileSync(prefs, 'utf8'));
        }
      }
    } catch {
      // prefs folder missing or unreadable
    }
    return null;
  }

  public static async getFullStatus(bridgeMode: 'cli' | 'mock' = 'cli', appPath?: string): Promise<AESystemStatus> {
    const installed = this.getInstalledVersions();
    const running = this.isAppRunning();
    const active = installed.find(v => v.appPath === appPath) || installed[0];
    const scriptingFileAccess = active ? this.getScriptingFileAccess(active.year) : null;

    const setupWarnings: string[] = [];
    if (!active && !(appPath && fs.existsSync(appPath))) {
      setupWarnings.push(
        'After Effects was not found. Install it, or set AE_APP_PATH to AfterFX.exe (Windows) or the .app bundle (macOS).'
      );
    }
    if (scriptingFileAccess === false) {
      setupWarnings.push(
        'Scripting file access looks disabled. In After Effects open Preferences > Scripting & Expressions and enable "Allow Scripts to Write Files and Access Network".'
      );
    }

    return {
      isAvailable: installed.length > 0 || !!(appPath && fs.existsSync(appPath)),
      installedVersions: installed,
      activeVersion: active ? active.versionName : null,
      isRunning: running.isRunning,
      processId: running.pid,
      bridgeMode,
      platform: process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'unsupported',
      scriptingFileAccess,
      setupWarnings
    };
  }
}
