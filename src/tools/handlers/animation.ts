import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleSetPropertyValue(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[];
    value: any;
  }
) {
  const script = ExtendScriptTemplates.setPropertyValue(params);
  const res = await bridge.executeScript(script, { undoName: `Set Property: ${params.propertyPath.join('.')}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to set property value');
  }
  return res.data;
}

export async function handleAddKeyframe(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[];
    time: number;
    value: any;
  }
) {
  const script = ExtendScriptTemplates.addKeyframe(params);
  const res = await bridge.executeScript(script, { undoName: `Add Keyframe at ${params.time}s` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to add keyframe');
  }
  return res.data;
}

export async function handleSetExpression(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[];
    expression: string;
    enabled?: boolean;
  }
) {
  const script = ExtendScriptTemplates.setExpression(params);
  const res = await bridge.executeScript(script, { undoName: 'Set Expression' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to set expression');
  }
  return res.data;
}
