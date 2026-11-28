import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleAddEffect(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectName: string;
  }
) {
  const script = ExtendScriptTemplates.addEffect(params);
  const res = await bridge.executeScript(script, { undoName: `Add Effect: ${params.effectName}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to add effect');
  }
  return res.data;
}

export async function handleSetEffectParameter(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectIdentifier: string | number;
    parameterName: string;
    value: any;
  }
) {
  const script = ExtendScriptTemplates.setEffectParameter(params);
  const res = await bridge.executeScript(script, { undoName: `Set Effect Param: ${params.parameterName}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to set effect parameter');
  }
  return res.data;
}

export async function handleRemoveEffect(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectIdentifier: string | number;
  }
) {
  const script = ExtendScriptTemplates.removeEffect(params);
  const res = await bridge.executeScript(script, { undoName: 'Remove Effect' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to remove effect');
  }
  return res.data;
}
