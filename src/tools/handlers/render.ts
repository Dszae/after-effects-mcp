import fs from 'node:fs';
import path from 'node:path';
import { IAEBridge } from '../../bridge/bridge-interface.js';
import { ExtendScriptTemplates } from '../../extendscript/templates.js';
import { RenderProgressUpdate } from '../../types/index.js';

const PNG_END = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]); // IEND chunk
const MAX_INLINE_IMAGE_BYTES = 4.5 * 1024 * 1024;

/** AE and aerender fail with "Directory does not exist" rather than creating output folders. */
function ensureOutputDir(bridge: IAEBridge, outputPath: string) {
  const dir = path.dirname(outputPath);
  if (bridge.mode === 'mock' || !path.isAbsolute(outputPath) || fs.existsSync(dir)) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // leave it to AE, which reports a clear "Directory does not exist" error
  }
}

/** saveFrameToPng returns before the file is fully written, so wait for a complete PNG. */
async function waitForPng(filePath: string, timeoutMs: number): Promise<Buffer | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        if (buf.length >= 8 && buf.subarray(-8).equals(PNG_END)) return buf;
      }
    } catch {
      // still being written
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return null;
}

export async function handleExportFrame(
  bridge: IAEBridge,
  params: {
    compIdentifier: string | number;
    time?: number;
    outputPath: string;
  }
) {
  ensureOutputDir(bridge, params.outputPath);
  const script = ExtendScriptTemplates.exportFrame(params);
  const res = await bridge.executeScript(script);
  if (!res.success) {
    throw new Error(res.error?.message || 'Failed to export frame');
  }
  // The mock bridge does not write files.
  if (bridge.mode === 'mock') return res.data;

  const png = await waitForPng(res.data?.outputPath || params.outputPath, 15000);
  if (!png) {
    throw new Error(`After Effects did not finish writing the frame to ${params.outputPath}`);
  }
  if (png.length > MAX_INLINE_IMAGE_BYTES) {
    return { ...res.data, imageOmitted: `Frame is ${(png.length / 1048576).toFixed(1)} MB; open outputPath to view it.` };
  }
  // The server turns imageBase64 into an MCP image block so multimodal clients can see the frame.
  return { ...res.data, imageBase64: png.toString('base64') };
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
  ensureOutputDir(bridge, params.outputPath);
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
  },
  onProgress?: (progress: RenderProgressUpdate) => void
) {
  let projectPath = params.projectPath;
  let warning: string | undefined;

  if (!projectPath && bridge.mode !== 'mock') {
    // aerender renders a file on disk, not the open window, so use the open project's saved file.
    const res = await bridge.executeScript<{ path: string | null; dirty: boolean }>(
      'return { path: app.project.file ? app.project.file.fsName : null, dirty: app.project.dirty };'
    );
    if (!res.success) {
      throw new Error(res.error?.message || 'Could not read the open project');
    }
    if (!res.data?.path) {
      throw new Error('The open project has never been saved. Save it first (ae_save_project with filePath) or pass projectPath.');
    }
    projectPath = res.data.path;
    if (res.data.dirty) {
      warning = 'The open project has unsaved changes; aerender rendered the last saved version. Save first to include them.';
    }
  }

  ensureOutputDir(bridge, params.outputPath);
  const result = await bridge.render({
    projectPath,
    compName: params.compName,
    outputPath: params.outputPath,
    startFrame: params.startFrame,
    endFrame: params.endFrame,
    renderSettingsTemplate: params.renderSettingsTemplate,
    outputModuleTemplate: params.outputModuleTemplate,
    onProgress
  });
  return warning ? { ...result, warning } : result;
}
