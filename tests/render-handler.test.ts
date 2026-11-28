import { describe, it, expect, vi } from 'vitest';
import { handleRenderComposition, handleExportFrame } from '../src/tools/handlers/render.js';
import { AEDetector } from '../src/bridge/detector.js';

function fakeCli(projectState: { path: string | null; dirty: boolean } | { error: string }) {
  return {
    mode: 'cli',
    executeScript: vi.fn(async () =>
      'error' in projectState
        ? { success: false, error: { message: projectState.error }, bridge: 'cli' }
        : { success: true, data: projectState, bridge: 'cli' }
    ),
    render: vi.fn(async (o: any) => ({ success: true, outputPath: o.outputPath, logs: [] }))
  } as any;
}

describe('ae_render_composition project resolution', () => {
  it('renders the open project file when no projectPath is given', async () => {
    const bridge = fakeCli({ path: 'C:/work/job.aep', dirty: false });
    const res = await handleRenderComposition(bridge, { compName: 'Main', outputPath: 'C:/o.mov' });
    expect(bridge.render.mock.calls[0][0].projectPath).toBe('C:/work/job.aep');
    expect(res).not.toHaveProperty('warning');
  });

  it('warns that unsaved changes are not rendered', async () => {
    const res: any = await handleRenderComposition(fakeCli({ path: 'C:/work/job.aep', dirty: true }), {
      compName: 'Main',
      outputPath: 'C:/o.mov'
    });
    expect(res.warning).toContain('unsaved changes');
  });

  it('refuses to render a project that was never saved', async () => {
    await expect(
      handleRenderComposition(fakeCli({ path: null, dirty: true }), { compName: 'Main', outputPath: 'C:/o.mov' })
    ).rejects.toThrow('never been saved');
  });

  it('surfaces AE errors while reading the project', async () => {
    await expect(
      handleRenderComposition(fakeCli({ error: 'AE busy' }), { compName: 'Main', outputPath: 'C:/o.mov' })
    ).rejects.toThrow('AE busy');
  });

  it('uses an explicit projectPath without asking AE', async () => {
    const bridge = fakeCli({ path: null, dirty: false });
    await handleRenderComposition(bridge, { projectPath: 'D:/x.aep', compName: 'Main', outputPath: 'C:/o.mov' });
    expect(bridge.executeScript).not.toHaveBeenCalled();
    expect(bridge.render.mock.calls[0][0].projectPath).toBe('D:/x.aep');
  });

  it('reports export errors from AE', async () => {
    const bridge = fakeCli({ error: 'Composition not found: X' });
    await expect(handleExportFrame(bridge, { compIdentifier: 'X', outputPath: 'C:/f.png' })).rejects.toThrow(
      'Composition not found'
    );
  });
});

describe('AEDetector on Windows', () => {
  it('reads the running process id and executable path', () => {
    const originalPlatform = process.platform;
    const originalExec = AEDetector.execSyncFn;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    AEDetector.execSyncFn = vi.fn().mockImplementation((cmd: string) =>
      cmd.startsWith('tasklist')
        ? '"AfterFX.exe","7604","Console","1","2,000,000 K"\r\n'
        : 'C:\Program Files\Adobe\Adobe After Effects 2024\Support Files\AfterFX.exe\r\n'
    ) as any;

    expect(AEDetector.isAppRunning()).toEqual({ isRunning: true, pid: 7604 });
    expect(AEDetector.getProcessPath(7604)).toBe('C:\Program Files\Adobe\Adobe After Effects 2024\Support Files\AfterFX.exe');

    AEDetector.execSyncFn = vi.fn().mockReturnValue('INFO: No tasks are running which match the specified criteria.') as any;
    expect(AEDetector.isAppRunning()).toEqual({ isRunning: false, pid: null });

    AEDetector.execSyncFn = originalExec;
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });
});

describe('output folders', () => {
  it('creates missing output folders but tolerates drive roots', async () => {
    const fs = (await import('node:fs')).default;
    const os = await import('node:os');
    const path = await import('node:path');
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-out-'));
    const target = path.join(base, 'renders', 'shot01', 'out.mov');
    const bridge = fakeCli({ path: 'C:/p.aep', dirty: false });

    await handleRenderComposition(bridge, { compName: 'Main', outputPath: target });
    expect(fs.existsSync(path.dirname(target))).toBe(true);

    const root = path.parse(process.cwd()).root;
    await expect(handleRenderComposition(bridge, { compName: 'Main', outputPath: path.join(root, 'final.mov') })).resolves.toBeDefined();
    fs.rmSync(base, { recursive: true, force: true });
  });
});
