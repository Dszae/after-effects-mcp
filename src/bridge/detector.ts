import fs from 'node:fs';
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
        const output = this.execSyncFn('tasklist /FI "IMAGENAME eq AfterFX.exe" /FO CSV /NH', {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        });
        if (output && output.toLowerCase().includes('afterfx.exe')) {
          const match = output.match(/"AfterFX\.exe","(\d+)"/i);
          const pid = match ? parseInt(match[1], 10) : null;
          return { isRunning: true, pid };
        }
      } else if (process.platform === 'darwin') {
        const output = this.execSyncFn('pgrep -x "Adobe After Effects"', {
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

  public static async getFullStatus(bridgeMode: 'cli' | 'socket' | 'mock' = 'cli'): Promise<AESystemStatus> {
    const installed = this.getInstalledVersions();
    const running = this.isAppRunning();
    const activeVersion = installed.length > 0 ? installed[0].versionName : null;

    return {
      isAvailable: installed.length > 0 || bridgeMode === 'mock',
      installedVersions: installed,
      activeVersion,
      isRunning: running.isRunning,
      processId: running.pid,
      bridgeMode,
      platform: process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'unsupported',
      project: {
        isOpen: running.isRunning,
        filePath: null,
        fileName: null,
        dirty: false,
        bitsPerChannel: 8,
        timeDisplayType: 'TIMECODE',
        totalItems: 0,
        compositionsCount: 0,
        footageCount: 0,
        folderCount: 0
      }
    };
  }
}
