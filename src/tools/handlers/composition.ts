import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleListCompositions(bridge: IAEBridge) {
  const script = ExtendScriptTemplates.listCompositions();
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to list compositions');
  }
  return res.data;
}

export async function handleGetComposition(bridge: IAEBridge, params: { compIdentifier: string | number }) {
  const script = ExtendScriptTemplates.getComposition(params.compIdentifier);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to get composition details');
  }
  return res.data;
}

export async function handleCreateComposition(
  bridge: IAEBridge,
  params: {
    name: string;
    width: number;
    height: number;
    pixelAspect?: number;
    duration: number;
    frameRate: number;
    bgColor?: number[];
  }
) {
  const script = ExtendScriptTemplates.createComposition(params);
  const res = await bridge.executeScript(script, { undoName: `Create Comp: ${params.name}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create composition');
  }
  return res.data;
}

export async function handleDuplicateComposition(
  bridge: IAEBridge,
  params: { compIdentifier: string | number; newName?: string }
) {
  const script = ExtendScriptTemplates.duplicateComposition(params.compIdentifier, params.newName);
  const res = await bridge.executeScript(script, { undoName: 'Duplicate Composition' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to duplicate composition');
  }
  return res.data;
}
