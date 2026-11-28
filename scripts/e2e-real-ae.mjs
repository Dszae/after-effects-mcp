// Release check against a real After Effects, over the real MCP stdio protocol (the way Claude/Cursor connect).
// Needs AE running with "Allow Scripts to Write Files and Access Network" on. Run `npm run build` first.
// Builds the README demo comp in a NEW project; ae_new_project refuses if the open project has unsaved changes.
//   npm run test:ae [-- <output folder>]
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'ae-mcp-e2e'));
fs.mkdirSync(outDir, { recursive: true });

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(repo, 'dist', 'index.js')],
  env: { ...process.env, AE_MCP_BRIDGE_MODE: 'auto' },
  stderr: 'pipe'
});
const client = new Client({ name: 'e2e', version: '1.0.0' });
await client.connect(transport);

const log = [];
async function call(name, args = {}, opts) {
  const t = Date.now();
  const res = await client.callTool({ name, arguments: args }, undefined, opts);
  const text = res.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
  const images = res.content.filter(c => c.type === 'image');
  const line = `${res.isError ? 'ERR ' : 'ok  '} ${name} (${Date.now() - t}ms)${images.length ? ` [image ${images[0].mimeType}, ${images[0].data.length} b64]` : ''} ${text.replace(/\s+/g, ' ').slice(0, 160)}`;
  console.log(line);
  log.push({ name, args, isError: !!res.isError });
  if (res.isError) throw new Error(text);
  return { text, images, json: (() => { try { return JSON.parse(text); } catch { return text; } })() };
}

const tools = await client.listTools();
console.log(`tools/list -> ${tools.tools.length} tools`);

const C = 'Promo Title';
await call('ae_get_system_status');
await call('ae_new_project');
await call('ae_create_composition', { name: C, width: 1920, height: 1080, duration: 6, frameRate: 30, bgColor: [0.03, 0.035, 0.06] });
await call('ae_create_solid_layer', { compIdentifier: C, name: 'Background', color: [0.03, 0.035, 0.06] });
await call('ae_create_shape_layer', { compIdentifier: C, name: 'Orb Violet', shapeType: 'ellipse', size: [820, 820], fillColor: [0.42, 0.3, 1], position: [1380, 380] });
await call('ae_create_shape_layer', { compIdentifier: C, name: 'Orb Cyan', shapeType: 'ellipse', size: [640, 640], fillColor: [0, 0.78, 0.95], position: [520, 760] });
await call('ae_set_expression', { compIdentifier: C, layerIdentifier: 'Orb Violet', propertyPath: ['Transform', 'Position'], expression: 'wiggle(0.4, 80)' });
await call('ae_set_expression', { compIdentifier: C, layerIdentifier: 'Orb Cyan', propertyPath: ['Transform', 'Position'], expression: 'wiggle(0.3, 90)' });
await call('ae_create_adjustment_layer', { compIdentifier: C, name: 'Soft Focus' });
await call('ae_add_effect', { compIdentifier: C, layerIdentifier: 'Soft Focus', effectName: 'ADBE Gaussian Blur 2' });
await call('ae_set_effect_parameter', { compIdentifier: C, layerIdentifier: 'Soft Focus', effectIdentifier: 1, parameterName: 'Blurriness', value: 300 });
await call('ae_create_text_layer', { compIdentifier: C, name: 'Title', text: 'MOTION, AUTOMATED', fontSize: 132, fontFamily: 'Arial-BoldMT', fillColor: [1, 1, 1], justification: 'CENTER', tracking: 60, position: [960, 520] });
await call('ae_create_text_layer', { compIdentifier: C, name: 'Subtitle', text: 'Built live in After Effects by an AI agent over MCP', fontSize: 40, fontFamily: 'ArialMT', fillColor: [0.72, 0.76, 0.88], justification: 'CENTER', position: [960, 610] });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Title', propertyPath: ['Transform', 'Opacity'], time: 0, value: 0 });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Title', propertyPath: ['Transform', 'Opacity'], time: 0.8, value: 100 });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Title', propertyPath: ['Transform', 'Scale'], time: 0, value: [86, 86] });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Title', propertyPath: ['Transform', 'Scale'], time: 1.2, value: [100, 100] });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Subtitle', propertyPath: ['Transform', 'Opacity'], time: 0.6, value: 0 });
await call('ae_add_keyframe', { compIdentifier: C, layerIdentifier: 'Subtitle', propertyPath: ['Transform', 'Opacity'], time: 1.4, value: 100 });
await call('ae_create_adjustment_layer', { compIdentifier: C, name: 'Glow Grade' });
await call('ae_add_effect', { compIdentifier: C, layerIdentifier: 'Glow Grade', effectName: 'ADBE Glo2' });
await call('ae_create_null_layer', { compIdentifier: C, name: 'Camera Rig' });
await call('ae_list_layers', { compIdentifier: C });

const frame = await call('ae_export_frame', { compIdentifier: C, time: 2.5, outputPath: path.join(outDir, 'export-frame.png') });
if (frame.images.length !== 1) throw new Error('expected an image content block from ae_export_frame');

await call('ae_save_project', { filePath: path.join(outDir, 'promo.aep') });
await call('ae_eval_script', { script: 'var c; for (var i = 1; i <= app.project.numItems; i++) if (app.project.item(i).name === "Promo Title") c = app.project.item(i); c.openInViewer(); c.time = 2.5; return c.name;' });

const progress = [];
const render = await call(
  'ae_render_composition',
  { compName: C, outputPath: path.join(outDir, 'render', 'promo_[####].tif'), startFrame: 0, endFrame: 89, outputModuleTemplate: 'TIFF Sequence with Alpha' },
  { onprogress: p => progress.push(p), timeout: 600000 }
);
console.log(`progress notifications: ${progress.length}, last: ${JSON.stringify(progress.at(-1))}`);
if (progress.length === 0) throw new Error('expected progress notifications');

const bad = await client.callTool({ name: 'ae_create_solid_layer', arguments: { compIdentifier: C, name: 'x', color: [3, 0, 0] } });
console.log(`validation error surfaced: ${bad.isError} -> ${bad.content[0].text.replace(/\s+/g, ' ').slice(0, 140)}`);

if (!bad.isError) throw new Error('expected invalid arguments to be rejected');

await client.close();
console.log(`E2E OK (${log.length} tool calls). Output in ${outDir}`);
