import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';

export async function handleGetProjectInfo(bridge: IAEBridge) {
  const script = ExtendScriptTemplates.getProjectInfo();
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to get project info');
  }
  return res.data;
}

export async function handleNewProject(bridge: IAEBridge) {
  const script = ExtendScriptTemplates.newProject();
  const res = await bridge.executeScript(script, { undoName: 'New Project' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to create new project');
  }
  return res.data;
}

export async function handleOpenProject(bridge: IAEBridge, params: { filePath: string }) {
  const script = ExtendScriptTemplates.openProject(params.filePath);
  const res = await bridge.executeScript(script, { undoName: 'Open Project' });
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to open project');
  }
  return res.data;
}

export async function handleSaveProject(bridge: IAEBridge, params: { filePath?: string }) {
  const script = ExtendScriptTemplates.saveProject(params.filePath);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to save project');
  }
  return res.data;
}

export async function handleCloseProject(bridge: IAEBridge, params: { saveChanges?: boolean }) {
  const script = ExtendScriptTemplates.closeProject(params.saveChanges !== false);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to close project');
  }
  return res.data;
}
