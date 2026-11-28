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

  it('should get full system status with fallback and bridgeMode', async () => {
    const status = await AEDetector.getFullStatus('mock');
    expect(status.bridgeMode).toBe('mock');
    expect(status.isAvailable).toBe(true);
    expect(status.platform).toBe(process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'unsupported');
    expect(status.project).toBeDefined();
    expect(status.project.bitsPerChannel).toBe(8);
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
