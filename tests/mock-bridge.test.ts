import { describe, it, expect, beforeEach } from 'vitest';
import { MockAEBridge } from '../src/bridge/mock-bridge.js';

describe('MockAEBridge Engine', () => {
  let bridge: MockAEBridge;

  beforeEach(() => {
    bridge = new MockAEBridge();
  });

  it('should initialize with clean default state', async () => {
    const status = await bridge.getStatus();
    expect(status.bridgeMode).toBe('mock');
    expect(status.isRunning).toBe(true);
    expect(status.project.isOpen).toBe(true);
    expect(status.project.fileName).toBe('Untitled Project.aep');
  });

  it('should handle project reset on app.newProject()', async () => {
    const res = await bridge.executeScript('app.newProject()');
    expect(res.success).toBe(true);
    expect(res.bridge).toBe('mock');
  });

  it('should handle open and save project scripts', async () => {
    const openRes = await bridge.executeScript('app.open(new File("C:\\\\Projects\\\\intro.aep"))');
    expect(openRes.success).toBe(true);
    expect(openRes.data.filePath).toBe('C:\\Projects\\intro.aep');

    const saveRes = await bridge.executeScript('app.project.save(new File("C:\\\\Projects\\\\saved.aep"))');
    expect(saveRes.success).toBe(true);
    expect(saveRes.data.filePath).toBe('C:\\Projects\\saved.aep');
  });

  it('should add compositions and maintain list', async () => {
    const addRes = await bridge.executeScript('app.project.items.addComp("Test Comp", 1920, 1080, 1, 10, 30)');
    expect(addRes.success).toBe(true);
    expect(addRes.data.name).toBe('Test Comp');

    const listRes = await bridge.executeScript('var comps = []; comps.push(item);');
    expect(listRes.success).toBe(true);
    expect(listRes.data.length).toBeGreaterThan(0);
  });

  it('should add text, solid, shape, and null layers', async () => {
    const textRes = await bridge.executeScript('comp.layers.addText("Headline")');
    expect(textRes.success).toBe(true);
    expect(textRes.data.type).toBe('Text');
    expect(textRes.data.text).toBe('Headline');

    const solidRes = await bridge.executeScript('comp.layers.addSolid([1,0,0], "Red Solid", 1920, 1080, 1, 10)');
    expect(solidRes.success).toBe(true);
    expect(solidRes.data.type).toBe('Solid');

    const shapeRes = await bridge.executeScript('comp.layers.addShape()');
    expect(shapeRes.success).toBe(true);
    expect(shapeRes.data.type).toBe('Shape');

    const nullRes = await bridge.executeScript('comp.layers.addNull()');
    expect(nullRes.success).toBe(true);
    expect(nullRes.data.type).toBe('Null');
  });

  it('should simulate render progress updates', async () => {
    const progressUpdates: any[] = [];
    const renderRes = await bridge.render({
      compName: 'Test Comp',
      outputPath: 'C:/Exports/test.mov',
      startFrame: 0,
      endFrame: 100,
      onProgress: (p) => progressUpdates.push(p)
    });

    expect(renderRes.success).toBe(true);
    expect(renderRes.outputPath).toBe('C:/Exports/test.mov');
    expect(progressUpdates.length).toBeGreaterThan(0);
    expect(progressUpdates[progressUpdates.length - 1].percentage).toBe(100);
  });
});
