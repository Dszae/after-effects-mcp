import { describe, it, expect, vi } from 'vitest';
import { AEDetector } from '../src/bridge/detector.js';
import fs from 'node:fs';
import * as childProcess from 'node:child_process';

describe('AEDetector', () => {
  it('should detect installed After Effects versions or return empty array safely', () => {
    const versions = AEDetector.getInstalledVersions();
    expect(Array.isArray(versions)).toBe(true);
    if (versions.length > 0) {
      expect(versions[0]).toHaveProperty('versionName');
      expect(versions[0]).toHaveProperty('year');
      expect(versions[0]).toHaveProperty('appPath');
      expect(typeof versions[0].year).toBe('number');
    }
  });

  it('should detect app running status without throwing', () => {
    const running = AEDetector.isAppRunning();
    expect(typeof running.isRunning).toBe('boolean');
    if (running.isRunning) {
      expect(typeof running.pid).toBe('number');
    } else {
      expect(running.pid).toBeNull();
    }
  });

  it('should get full system status with setup warnings', async () => {
    const status = await AEDetector.getFullStatus('cli');
    expect(status.bridgeMode).toBe('cli');
    expect(status.platform).toBe(process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'unsupported');
    expect(Array.isArray(status.setupWarnings)).toBe(true);
    if (!status.isAvailable) {
      expect(status.setupWarnings!.join(' ')).toContain('AE_APP_PATH');
    }
  });

  it('should read the scripting file-access preference from AE prefs', () => {
    vi.spyOn(fs, 'readdirSync').mockReturnValue(['24.1', '24.6', '25.0'] as any);
    vi.spyOn(fs, 'existsSync').mockImplementation((p: any) => String(p).includes('24.6'));
    const read = vi.spyOn(fs, 'readFileSync');

    read.mockReturnValue('"Pref_SCRIPTING_FILE_NETWORK_SECURITY" = "1"\n');
    expect(AEDetector.getScriptingFileAccess(2024)).toBe(true);
    expect(String(read.mock.calls[0][0])).toContain('Adobe After Effects 24.6 Prefs.txt');

    read.mockReturnValue('"Pref_SCRIPTING_FILE_NETWORK_SECURITY" = "0"\n');
    expect(AEDetector.getScriptingFileAccess(2024)).toBe(false);
    expect(AEDetector.getScriptingFileAccess(2023)).toBeNull();

    vi.spyOn(fs, 'readdirSync').mockReturnValue(['17.7', '18.4', '22.6'] as any);
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    AEDetector.getScriptingFileAccess(2021);
    expect(String(read.mock.lastCall![0])).toContain('Adobe After Effects 18.4 Prefs.txt');
    AEDetector.getScriptingFileAccess(2022);
    expect(String(read.mock.lastCall![0])).toContain('Adobe After Effects 22.6 Prefs.txt');
    vi.restoreAllMocks();
  });

  it('should resolve the running app bundle on macOS', () => {
    const originalPlatform = process.platform;
    const originalExec = AEDetector.execSyncFn;
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    AEDetector.execSyncFn = vi.fn().mockReturnValue(
      '/Applications/Adobe After Effects 2024/Adobe After Effects 2024.app/Contents/MacOS/After Effects\n' as any
    );

    expect(AEDetector.getProcessPath(42)).toBe('/Applications/Adobe After Effects 2024/Adobe After Effects 2024.app');

    AEDetector.execSyncFn = originalExec;
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  it('should detect Mac installations when on darwin platform', () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, 'platform', { value: 'darwin' });

    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'readdirSync').mockReturnValue(['Adobe After Effects 2025'] as any);

    const macVersions = AEDetector.getInstalledVersions();
    expect(macVersions.length).toBeGreaterThan(0);
    expect(macVersions[0].year).toBe(2025);

    Object.defineProperty(process, 'platform', { value: originalPlatform });
    vi.restoreAllMocks();
  });

  it('should detect Mac running process via pgrep when on darwin platform', () => {
    const originalPlatform = process.platform;
    const originalExec = AEDetector.execSyncFn;
    Object.defineProperty(process, 'platform', { value: 'darwin' });

    AEDetector.execSyncFn = vi.fn().mockReturnValue('9876\n' as any);

    const running = AEDetector.isAppRunning();
    expect(running.isRunning).toBe(true);
    expect(running.pid).toBe(9876);

    AEDetector.execSyncFn = originalExec;
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });
});
