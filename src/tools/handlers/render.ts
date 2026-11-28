import fs from 'node:fs';
import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleExportFrame(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    time?: number;
    outputPath: string;
  }
) {
  const script = ExtendScriptTemplates.exportFrame(params);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to export frame');
  }

  let base64Preview: string | null = null;
  if (fs.existsSync(params.outputPath)) {
    try {
      const buffer = fs.readFileSync(params.outputPath);
      base64Preview = buffer.toString('base64');
    } catch {
      // ignore
    }
  }

  return {
    ...res.data,
    hasImageBuffer: base64Preview !== null,
    base64Preview: base64Preview ? `data:image/png;base64,${base64Preview.slice(0, 100)}...` : undefined
  };
}

export async function handleRenderQueueAdd(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    outputPath: string;
    renderSettingsTemplate?: string;
    outputModuleTemplate?: string;
  }
) {
  const script = ExtendScriptTemplates.renderQueueAdd(params);
  const res = await bridge.executeScript(script, { undoName: 'Add to Render Queue' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to add to render queue');
  }
  return res.data;
}

export async function handleRenderComposition(
  bridge: IAEBridge,
  params: {
    projectPath?: string;
    compName: string;
    outputPath: string;
    startFrame?: number;
    endFrame?: number;
    renderSettingsTemplate?: string;
    outputModuleTemplate?: string;
  }
) {
  return await bridge.render({
    projectPath: params.projectPath,
    compName: params.compName,
    outputPath: params.outputPath,
    startFrame: params.startFrame,
    endFrame: params.endFrame,
    renderSettingsTemplate: params.renderSettingsTemplate,
    outputModuleTemplate: params.outputModuleTemplate
  });
}
