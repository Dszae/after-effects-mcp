import { describe, it, expect, vi } from 'vitest';
import { CLIBridge } from '../src/bridge/cli-bridge.js';
import fs from 'node:fs';
import EventEmitter from 'node:events';

describe('CLIBridge Full Execution', () => {
  it('should initialize with default paths or custom options', () => {
    const bridge = new CLIBridge({
      appPath: 'C:\\FakePath\\AfterFX.exe',
      aerenderPath: 'C:\\FakePath\\aerender.exe'
    });
    expect(bridge.mode).toBe('cli');
  });

  it('should return error when appPath does not exist', async () => {
    const bridge = new CLIBridge({
      appPath: 'C:\\NonExistentPath\\AfterFX.exe'
    });
    const ready = await bridge.isReady();
    expect(ready).toBe(false);

    const execRes = await bridge.executeScript('return 123;');
    expect(execRes.success).toBe(false);
    expect(execRes.error?.message).toContain('not found');
  });

  it('should execute script and read output file successfully when mocked', async () => {
    const tempApp = 'C:/temp/fake_AfterFX.exe';
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);

    vi.spyOn(fs, 'readFileSync').mockImplementation((p: any) => {
      if (typeof p === 'string' && p.includes('ae_resp_')) {
        return JSON.stringify({ success: true, data: { rendered: true } });
      }
      return '';
    });

    const mockSpawn = vi.fn().mockImplementation(() => {
      const emitter = new EventEmitter() as any;
      emitter.unref = vi.fn();
      return emitter;
    });

    const bridge = new CLIBridge({
      appPath: tempApp,
      spawnFn: mockSpawn as any
    });

    const res = await bridge.executeScript('return { rendered: true };', { timeoutMs: 500 });

    expect(res.success).toBe(true);
    expect(res.data).toEqual({ rendered: true });

    vi.restoreAllMocks();
  });

  it('should render via aerender with stdout progress tracking when mocked', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);

    const mockSpawn = vi.fn().mockImplementation(() => {
      const emitter = new EventEmitter() as any;
      emitter.stdout = new EventEmitter();
      emitter.stderr = new EventEmitter();

      setTimeout(() => {
        emitter.stdout.emit('data', Buffer.from('PROGRESS: Frame 50 of 100\n'));
        emitter.stdout.emit('data', Buffer.from('PROGRESS: Frame 100 of 100\n'));
        emitter.emit('close', 0);
      }, 50);

      return emitter;
    });

    const progressUpdates: any[] = [];
    const bridge = new CLIBridge({
      aerenderPath: 'C:/fake/aerender.exe',
      spawnFn: mockSpawn as any
    });

    const res = await bridge.render({
      compName: 'MainComp',
      outputPath: 'C:/out.mov',
      startFrame: 0,
      endFrame: 100,
      renderSettingsTemplate: 'Draft',
      outputModuleTemplate: 'Lossless',
      onProgress: (p) => progressUpdates.push(p)
    });

    expect(res.success).toBe(true);
    expect(res.totalFramesRendered).toBe(100);
    expect(progressUpdates.length).toBe(2);

    vi.restoreAllMocks();
  });
});
