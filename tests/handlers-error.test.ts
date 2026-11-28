import { describe, it, expect } from 'vitest';
import { IAEBridge } from '../src/bridge/bridge-interface.js';
import * as projectHandlers from '../src/tools/handlers/project.js';
import * as compHandlers from '../src/tools/handlers/composition.js';
import * as layerHandlers from '../src/tools/handlers/layer.js';
import * as animHandlers from '../src/tools/handlers/animation.js';
import * as effectHandlers from '../src/tools/handlers/effects.js';
import * as renderHandlers from '../src/tools/handlers/render.js';
import * as systemHandlers from '../src/tools/handlers/system.js';

describe('Handler Error Branches Coverage', () => {
  const failingBridge: IAEBridge = {
    mode: 'mock',
    async getStatus() {
      throw new Error('Status failed');
    },
    async executeScript() {
      return { success: false, error: { message: 'ExtendScript synthetic error' }, bridge: 'mock' };
    },
    async render() {
      throw new Error('Render failed');
    },
    async isReady() {
      return false;
    }
  };

  it('project handlers should throw on bridge failure', async () => {
    await expect(projectHandlers.handleGetProjectInfo(failingBridge)).rejects.toThrow('synthetic error');
    await expect(projectHandlers.handleNewProject(failingBridge)).rejects.toThrow('synthetic error');
    await expect(projectHandlers.handleOpenProject(failingBridge, { filePath: 'test.aep' })).rejects.toThrow('synthetic error');
    await expect(projectHandlers.handleSaveProject(failingBridge, { filePath: 'test.aep' })).rejects.toThrow('synthetic error');
    await expect(projectHandlers.handleCloseProject(failingBridge, {})).rejects.toThrow('synthetic error');
  });

  it('composition handlers should throw on bridge failure', async () => {
    await expect(compHandlers.handleListCompositions(failingBridge)).rejects.toThrow('synthetic error');
    await expect(compHandlers.handleGetComposition(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(compHandlers.handleCreateComposition(failingBridge, { name: 'Comp', width: 1920, height: 1080, duration: 10, frameRate: 30 })).rejects.toThrow('synthetic error');
    await expect(compHandlers.handleDuplicateComposition(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
  });

  it('layer handlers should throw on bridge failure', async () => {
    await expect(layerHandlers.handleListLayers(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateTextLayer(failingBridge, { compIdentifier: 'Comp 1', text: 'Hi' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateSolidLayer(failingBridge, { compIdentifier: 'Comp 1', name: 'S', color: [1, 0, 0] })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateShapeLayer(failingBridge, { compIdentifier: 'Comp 1', shapeType: 'rectangle', size: [100, 100] })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateNullLayer(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateCameraLayer(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateLightLayer(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleCreateAdjustmentLayer(failingBridge, { compIdentifier: 'Comp 1' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleImportFootage(failingBridge, { filePath: 'logo.png' })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleModifyLayer(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1 })).rejects.toThrow('synthetic error');
    await expect(layerHandlers.handleDeleteLayer(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1 })).rejects.toThrow('synthetic error');
  });

  it('animation handlers should throw on bridge failure', async () => {
    await expect(animHandlers.handleSetPropertyValue(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, propertyPath: ['Transform', 'Opacity'], value: 0 })).rejects.toThrow('synthetic error');
    await expect(animHandlers.handleAddKeyframe(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, propertyPath: ['Transform', 'Opacity'], time: 1, value: 0 })).rejects.toThrow('synthetic error');
    await expect(animHandlers.handleSetExpression(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, propertyPath: ['Transform', 'Opacity'], expression: 'wiggle(1, 1)' })).rejects.toThrow('synthetic error');
  });

  it('effects handlers should throw on bridge failure', async () => {
    await expect(effectHandlers.handleAddEffect(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, effectName: 'Blur' })).rejects.toThrow('synthetic error');
    await expect(effectHandlers.handleSetEffectParameter(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, effectIdentifier: 1, parameterName: 'P', value: 1 })).rejects.toThrow('synthetic error');
    await expect(effectHandlers.handleRemoveEffect(failingBridge, { compIdentifier: 'Comp 1', layerIdentifier: 1, effectIdentifier: 1 })).rejects.toThrow('synthetic error');
  });

  it('render and system handlers should throw on bridge failure', async () => {
    await expect(renderHandlers.handleExportFrame(failingBridge, { compIdentifier: 'Comp 1', outputPath: 'frame.png' })).rejects.toThrow('synthetic error');
    await expect(renderHandlers.handleRenderQueueAdd(failingBridge, { compIdentifier: 'Comp 1', outputPath: 'out.mov' })).rejects.toThrow('synthetic error');
    await expect(systemHandlers.handleEvalScript(failingBridge, { script: 'bad()' })).rejects.toThrow('synthetic error');
  });
});
