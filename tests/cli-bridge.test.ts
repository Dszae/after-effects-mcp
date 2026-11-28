import { describe, it, expect, vi, afterEach } from 'vitest';
import { CLIBridge, timecodeToFrames } from '../src/bridge/cli-bridge.js';
import { BridgeFactory } from '../src/bridge/factory.js';
import { AEDetector } from '../src/bridge/detector.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import EventEmitter from 'node:events';

const realExists = fs.existsSync;

function fakeProcess() {
  const emitter = new EventEmitter() as any;
  emitter.unref = vi.fn();
  emitter.stdout = new EventEmitter();
  emitter.stderr = new EventEmitter();
  return emitter;
}

/** aerender that prints `lines` and exits with `code`. Returns the spawn mock. */
function fakeAerender(lines: string[], code = 0) {
  return vi.fn().mockImplementation(() => {
    const p = fakeProcess();
    setTimeout(() => {
      // split mid-line to prove partial chunks are buffered
      const text = lines.join('\r\n') + '\r\n';
      const cut = Math.floor(text.length / 2);
      p.stdout.emit('data', Buffer.from(text.slice(0, cut)));
      p.stdout.emit('data', Buffer.from(text.slice(cut)));
      p.emit('close', code);
    }, 5);
    return p;
  });
}

const REAL_LOG = [
  'aerender version 24.1x78',
  'PROGRESS: Launching After Effects...',
  'PROGRESS:  Duration: 0:00:00:05',
  'PROGRESS:  Frame Rate: 30.00 (comp)',
  'PROGRESS:  Output To: C:\\out\\r_[####].tif',
  'PROGRESS:  0:00:00:00 (1): 0 Seconds',
  'PROGRESS:  0:00:00:01 (2): 0 Seconds',
  'PROGRESS:  0:00:00:02 (3): 0 Seconds',
  'PROGRESS:  0:00:00:03 (4): 0 Seconds',
  'PROGRESS:  0:00:00:04 (5): 0 Seconds'
];

describe('CLIBridge', () => {
  afterEach(() => vi.restoreAllMocks());

  it('initializes with custom paths', () => {
    const bridge = new CLIBridge({ appPath: 'C:\\FakePath\\AfterFX.exe', aerenderPath: 'C:\\FakePath\\aerender.exe' });
    expect(bridge.mode).toBe('cli');
  });

  it('returns a clear error when the app is missing', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: false, pid: null });
    const bridge = new CLIBridge({ appPath: 'C:\\NonExistentPath\\AfterFX.exe' });
    expect(await bridge.isReady()).toBe(false);
    const res = await bridge.executeScript('return 123;');
    expect(res.success).toBe(false);
    expect(res.error?.message).toContain('not found');
  });

  it('runs a script and reads the JSON response', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: null });
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'readFileSync').mockImplementation((p: any) =>
      String(p).includes('ae_resp_') ? JSON.stringify({ success: true, data: { rendered: true } }) : ''
    );
    const spawnFn = vi.fn().mockImplementation(fakeProcess);
    const bridge = new CLIBridge({ appPath: 'C:/temp/fake_AfterFX.exe', spawnFn: spawnFn as any });

    const res = await bridge.executeScript('return { rendered: true };', { timeoutMs: 500 });
    expect(res.success).toBe(true);
    expect(res.data).toEqual({ rendered: true });
    if (process.platform !== 'darwin') {
      expect(spawnFn.mock.calls[0][1][0]).toBe('-r');
    }
  });

  it('cancels a timed-out script so AE will not run it later', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: null });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-mcp-test-'));
    const appPath = path.join(tempDir, 'AfterFX.exe');
    fs.writeFileSync(appPath, '');
    const bridge = new CLIBridge({ appPath, tempDir, spawnFn: vi.fn().mockImplementation(fakeProcess) as any });

    const res = await bridge.executeScript('return 1;', { timeoutMs: 250 });
    expect(res.success).toBe(false);
    expect(res.error?.message).toContain('did not respond');
    expect(res.error?.message).toContain('Allow Scripts to Write Files');

    const files = fs.readdirSync(tempDir);
    const cancel = files.find(f => f.startsWith('ae_cancel_'))!;
    const script = files.find(f => f.startsWith('ae_exec_'))!;
    expect(cancel).toBeDefined();
    // the left-behind script checks for exactly this marker before doing anything
    expect(fs.readFileSync(path.join(tempDir, script), 'utf8')).toContain(cancel);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('uses AppleScript DoScriptFile on macOS', async () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: null });
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({ success: true, data: 1 }));
    const spawnFn = vi.fn().mockImplementation(fakeProcess);
    const bridge = new CLIBridge({
      appPath: '/Applications/Adobe After Effects 2024/Adobe After Effects 2024.app',
      spawnFn: spawnFn as any
    });

    await bridge.executeScript('return 1;', { timeoutMs: 500 });
    Object.defineProperty(process, 'platform', { value: originalPlatform });

    expect(spawnFn.mock.calls[0][0]).toBe('osascript');
    expect(spawnFn.mock.calls[0][1][1]).toMatch(/^tell application "Adobe After Effects 2024" to DoScriptFile ".*ae_exec_.*\.jsx"$/);
  });

  it('reports a failed launch instead of waiting for the timeout', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: null });
    vi.spyOn(fs, 'existsSync').mockImplementation((p: any) => !String(p).includes('ae_resp_'));
    const spawnFn = vi.fn().mockImplementation(() => {
      const p = fakeProcess();
      setTimeout(() => p.emit('error', new Error('EACCES')), 5);
      return p;
    });
    const bridge = new CLIBridge({ appPath: 'C:/x/AfterFX.exe', spawnFn: spawnFn as any });

    const started = Date.now();
    const res = await bridge.executeScript('return 1;', { timeoutMs: 5000 });
    expect(res.error?.message).toContain('Could not start After Effects: EACCES');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('sends scripts to the AE version that is already open', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: 7604 });
    const getPath = vi.spyOn(AEDetector, 'getProcessPath').mockReturnValue('C:/AE2024/AfterFX.exe');
    vi.spyOn(AEDetector, 'getInstalledVersions').mockReturnValue([
      { versionName: 'Adobe After Effects 2025', year: 2025, appPath: 'C:/AE2025/AfterFX.exe', aerenderPath: '' },
      { versionName: 'Adobe After Effects 2024', year: 2024, appPath: 'C:/AE2024/AfterFX.exe', aerenderPath: '' }
    ]);
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({ success: true, data: 1 }));
    const spawnFn = vi.fn().mockImplementation(fakeProcess);
    const bridge = new CLIBridge({ spawnFn: spawnFn as any });

    await bridge.executeScript('return 1;', { timeoutMs: 500 });
    await bridge.executeScript('return 1;', { timeoutMs: 500 });

    const launched = spawnFn.mock.calls.map(c => (c[0] === 'osascript' ? c[1][1] : c[0]));
    if (process.platform !== 'darwin') expect(launched).toEqual(['C:/AE2024/AfterFX.exe', 'C:/AE2024/AfterFX.exe']);
    expect(getPath).toHaveBeenCalledTimes(1); // looked up once per AE process
  });

  it('runs scripts one at a time in call order', async () => {
    vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: null });
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    let finished = 0;
    vi.spyOn(fs, 'readFileSync').mockImplementation(() => JSON.stringify({ success: true, data: ++finished }));
    const finishedAtSpawn: number[] = [];
    const spawnFn = vi.fn().mockImplementation(() => {
      finishedAtSpawn.push(finished);
      return fakeProcess();
    });
    const bridge = new CLIBridge({ appPath: 'C:/x/AfterFX.exe', spawnFn: spawnFn as any });

    const results = await Promise.all([1, 2, 3].map(() => bridge.executeScript('', { timeoutMs: 500 })));
    expect(results.map(r => r.data)).toEqual([1, 2, 3]);
    expect(finishedAtSpawn).toEqual([0, 1, 2]);
  });

  it('parses real aerender progress and the actual output path', async () => {
    vi.spyOn(fs, 'existsSync').mockImplementation((p: any) => String(p).includes('aerender') || realExists(p));
    const spawnFn = fakeAerender(REAL_LOG);
    const progress: any[] = [];
    const bridge = new CLIBridge({ aerenderPath: 'C:/fake/aerender.exe', spawnFn: spawnFn as any });

    const res = await bridge.render({
      projectPath: 'C:/p.aep',
      compName: 'Main',
      outputPath: 'C:/out/r_[####].png',
      renderSettingsTemplate: 'Best Settings',
      outputModuleTemplate: 'TIFF Sequence with Alpha',
      onProgress: p => progress.push(p)
    });

    expect(res.success).toBe(true);
    expect(res.totalFramesRendered).toBe(5);
    expect(res.outputPath).toBe('C:\\out\\r_[####].tif');
    expect(progress.map(p => p.frame)).toEqual([1, 2, 3, 4, 5]);
    expect(progress[4]).toMatchObject({ totalFrames: 5, percentage: 100, status: 'finished' });

    const args: string[] = spawnFn.mock.calls[0][1];
    expect(args).toContain('-RStemplate');
    expect(args).toContain('-OMtemplate');
  });

  it('fails when aerender logs an error even though it exits 0', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    const spawnFn = fakeAerender([
      'PROGRESS:  An unexpected error occurred while exporting a composition.',
      'Error Code: 9988',
      'WARNING:After Effects warning: logged one error - "error: Rendering error while writing to file"'
    ]);
    const bridge = new CLIBridge({ aerenderPath: 'C:/fake/aerender.exe', spawnFn: spawnFn as any });
    await expect(
      bridge.render({ projectPath: 'C:/p.aep', compName: 'Main', outputPath: 'C:/o.mp4' })
    ).rejects.toThrow(/aerender failed[\s\S]*9988/);
  });

  it('fails on aerender syntax errors', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    const spawnFn = fakeAerender(['aerender SYNTAX ERROR: Illegal argument flag: -Foo']);
    const bridge = new CLIBridge({ aerenderPath: 'C:/fake/aerender.exe', spawnFn: spawnFn as any });
    await expect(bridge.render({ projectPath: 'C:/p.aep', compName: 'Main', outputPath: 'C:/o.mov' })).rejects.toThrow(
      'SYNTAX ERROR'
    );
  });

  it('requires a project file for aerender', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    const bridge = new CLIBridge({ aerenderPath: 'C:/fake/aerender.exe' });
    await expect(bridge.render({ compName: 'Main', outputPath: 'C:/o.mov' })).rejects.toThrow('projectPath');
  });

  it('converts aerender timecodes to frames', () => {
    expect(timecodeToFrames('0:00:00:05', 30)).toBe(5);
    expect(timecodeToFrames('0:00:10:00', 24)).toBe(240);
    expect(timecodeToFrames('0;00;01;02', 30)).toBe(32);
    expect(timecodeToFrames('120', 30)).toBe(120);
  });
});

describe('BridgeFactory', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates the mock bridge only when asked', async () => {
    expect((await BridgeFactory.createBridge({ preferMode: 'mock' })).mode).toBe('mock');
  });

  it('auto mode never falls back to the mock', async () => {
    vi.stubEnv('AE_MCP_BRIDGE_MODE', '');
    expect((await BridgeFactory.createBridge({ preferMode: 'auto' })).mode).toBe('cli');
    expect((await BridgeFactory.createBridge({ preferMode: 'cli' })).mode).toBe('cli');
  });

  it('honours AE_APP_PATH', async () => {
    vi.stubEnv('AE_APP_PATH', 'Z:/custom/AfterFX.exe');
    const bridge = await BridgeFactory.createBridge({ preferMode: 'cli' });
    const res = await bridge.executeScript('return 1;');
    expect(res.error?.message).toContain('Z:/custom/AfterFX.exe');
  });
});
