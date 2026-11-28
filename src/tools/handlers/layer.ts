import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleListLayers(bridge: IAEBridge, params: { compIdentifier: string | number }) {
  const script = ExtendScriptTemplates.getComposition(params.compIdentifier);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to list layers');
  }
  return res.data?.layers || [];
}

export async function handleCreateTextLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    text: string;
    name?: string;
    fontSize?: number;
    fontFamily?: string;
    fillColor?: number[];
    strokeColor?: number[];
    strokeWidth?: number;
    position?: number[];
    justification?: 'LEFT' | 'CENTER' | 'RIGHT' | 'FULL';
    tracking?: number;
  }
) {
  const script = ExtendScriptTemplates.createTextLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Text: ${params.text.slice(0, 20)}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create text layer');
  }
  return res.data;
}

export async function handleCreateSolidLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name: string;
    color: number[];
    width?: number;
    height?: number;
    duration?: number;
  }
) {
  const script = ExtendScriptTemplates.createSolidLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Solid: ${params.name}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create solid layer');
  }
  return res.data;
}

export async function handleCreateShapeLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name?: string;
    shapeType: 'rectangle' | 'ellipse';
    size: [number, number];
    fillColor?: number[];
    strokeColor?: number[];
    strokeWidth?: number;
    position?: number[];
  }
) {
  const script = ExtendScriptTemplates.createShapeLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Shape: ${params.name || params.shapeType}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create shape layer');
  }
  return res.data;
}

export async function handleCreateNullLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name?: string;
    duration?: number;
  }
) {
  const script = ExtendScriptTemplates.createNullLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Null: ${params.name || 'Controller'}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create null layer');
  }
  return res.data;
}

export async function handleCreateCameraLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name?: string;
    centerPoint?: [number, number];
  }
) {
  const script = ExtendScriptTemplates.createCameraLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Camera: ${params.name || 'Camera'}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create camera layer');
  }
  return res.data;
}

export async function handleCreateLightLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name?: string;
    centerPoint?: [number, number];
  }
) {
  const script = ExtendScriptTemplates.createLightLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Light: ${params.name || 'Light'}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create light layer');
  }
  return res.data;
}

export async function handleCreateAdjustmentLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    name?: string;
  }
) {
  const script = ExtendScriptTemplates.createAdjustmentLayer(params);
  const res = await bridge.executeScript(script, { undoName: `Create Adjustment Layer: ${params.name || 'Grade'}` });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create adjustment layer');
  }
  return res.data;
}

export async function handleImportFootage(
  bridge: IAEBridge,
  params: {
    filePath: string;
    compIdentifier?: string | number;
  }
) {
  const script = ExtendScriptTemplates.importFootage(params);
  const res = await bridge.executeScript(script, { undoName: 'Import Footage' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to import footage');
  }
  return res.data;
}

export async function handleModifyLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    name?: string;
    enabled?: boolean;
    locked?: boolean;
    is3D?: boolean;
    parentIndex?: number | null;
    inPoint?: number;
    outPoint?: number;
    startTime?: number;
    transform?: {
      position?: number[];
      scale?: number[];
      rotation?: number;
      opacity?: number;
      anchorPoint?: number[];
    };
  }
) {
  const script = ExtendScriptTemplates.modifyLayer(params);
  const res = await bridge.executeScript(script, { undoName: 'Modify Layer' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to modify layer');
  }
  return res.data;
}

export async function handleDeleteLayer(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
  }
) {
  const script = ExtendScriptTemplates.deleteLayer(params.compIdentifier, params.layerIdentifier);
  const res = await bridge.executeScript(script, { undoName: 'Delete Layer' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to delete layer');
  }
  return res.data;
}
