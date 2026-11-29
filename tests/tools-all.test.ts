import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ToolRegistry } from '../src/tools/registry.js';
import { MockAEBridge } from '../src/bridge/mock-bridge.js';
import { AEDetector } from '../src/bridge/detector.js';

describe('ToolRegistry Complete Suite', () => {
  let registry: ToolRegistry;
  let bridge: MockAEBridge;

  beforeEach(() => {
    bridge = new MockAEBridge();
    registry = new ToolRegistry(bridge);
  });

  it('should list all tools with valid MCP JSON schema definitions', () => {
    const tools = registry.getToolsList();
    expect(tools.length).toBeGreaterThanOrEqual(30);

    for (const tool of tools) {
      expect(tool.name).toBeDefined();
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  describe('System Tools', () => {
    it('ae_get_system_status', async () => {
      const res = await registry.executeTool('ae_get_system_status', {});
      expect(res.isAvailable).toBe(true);
      expect(res.bridgeMode).toBe('mock');
    });

    describe('ae_launch_app', () => {
      // Stub detection so the test never depends on (or launches) a real After Effects.
      const ae2024 = { year: 2024, versionName: 'Adobe After Effects 2024', appPath: '/fake/AfterFX.exe' };
      afterEach(() => vi.restoreAllMocks());

      it('reports an already running After Effects', async () => {
        vi.spyOn(AEDetector, 'getInstalledVersions').mockReturnValue([ae2024] as any);
        vi.spyOn(AEDetector, 'isAppRunning').mockReturnValue({ isRunning: true, pid: 1234 } as any);
        const res = await registry.executeTool('ae_launch_app', { versionYear: 2024 });
        expect(res).toMatchObject({ success: true, alreadyRunning: true, appPath: '/fake/AfterFX.exe' });
      });

      it('fails when no After Effects is installed', async () => {
        vi.spyOn(AEDetector, 'getInstalledVersions').mockReturnValue([]);
        await expect(registry.executeTool('ae_launch_app', {})).rejects.toThrow('No Adobe After Effects installation found');
      });

      it('fails when the requested year is not installed', async () => {
        vi.spyOn(AEDetector, 'getInstalledVersions').mockReturnValue([ae2024] as any);
        await expect(registry.executeTool('ae_launch_app', { versionYear: 2022 })).rejects.toThrow('After Effects 2022 is not installed');
      });
    });

    it('ae_eval_script', async () => {
      const res = await registry.executeTool('ae_eval_script', {
        script: 'app.newProject()',
        undoName: 'Test Reset'
      });
      expect(res.success).toBe(true);
    });
  });

  describe('Project Tools', () => {
    it('ae_get_project_info', async () => {
      const res = await registry.executeTool('ae_get_project_info', {});
      expect(res).toBeDefined();
    });

    it('ae_new_project', async () => {
      const res = await registry.executeTool('ae_new_project', {});
      expect(res.success).toBe(true);
    });

    it('ae_open_project', async () => {
      const res = await registry.executeTool('ae_open_project', { filePath: 'C:/test.aep' });
      expect(res.success).toBe(true);
      expect(res.filePath).toBe('C:/test.aep');
    });

    it('ae_save_project', async () => {
      const res1 = await registry.executeTool('ae_save_project', { filePath: 'C:/saved.aep' });
      expect(res1.success).toBe(true);

      const res2 = await registry.executeTool('ae_save_project', {});
      expect(res2.success).toBe(true);
    });

    it('ae_close_project', async () => {
      const res = await registry.executeTool('ae_close_project', { saveChanges: false });
      expect(res.success).toBe(true);
    });
  });

  describe('Composition Tools', () => {
    it('ae_create_composition', async () => {
      const res = await registry.executeTool('ae_create_composition', {
        name: 'NewComp',
        width: 1920,
        height: 1080,
        duration: 12,
        frameRate: 60
      });
      expect(res.id).toBeDefined();
      expect(res.name).toBe('NewComp');
    });

    it('ae_list_compositions', async () => {
      await registry.executeTool('ae_create_composition', { name: 'Comp A', width: 1920, height: 1080, duration: 5, frameRate: 30 });
      const res = await registry.executeTool('ae_list_compositions', {});
      expect(Array.isArray(res)).toBe(true);
      expect(res.length).toBeGreaterThan(0);
    });

    it('ae_get_composition', async () => {
      const res = await registry.executeTool('ae_get_composition', { compIdentifier: 'Comp 1' });
      expect(res).toBeDefined();
    });

    it('ae_duplicate_composition', async () => {
      const res = await registry.executeTool('ae_duplicate_composition', {
        compIdentifier: 'Comp 1',
        newName: 'Comp 1 Copy'
      });
      expect(res).toBeDefined();
    });
  });

  describe('Layer Tools', () => {
    it('ae_create_text_layer', async () => {
      const res = await registry.executeTool('ae_create_text_layer', {
        compIdentifier: 'Comp 1',
        text: 'Motion Graphics AI',
        fontSize: 64,
        justification: 'CENTER'
      });
      expect(res.text).toBe('Motion Graphics AI');
      expect(res.type).toBe('Text');
    });

    it('ae_create_solid_layer', async () => {
      const res = await registry.executeTool('ae_create_solid_layer', {
        compIdentifier: 'Comp 1',
        name: 'Background Solid',
        color: [0.1, 0.2, 0.3]
      });
      expect(res.type).toBe('Solid');
      expect(res.name).toBe('Solid 1');
    });

    it('ae_create_shape_layer', async () => {
      const resRect = await registry.executeTool('ae_create_shape_layer', {
        compIdentifier: 'Comp 1',
        shapeType: 'rectangle',
        size: [400, 200],
        fillColor: [1, 0.5, 0]
      });
      expect(resRect.type).toBe('Shape');

      const resEllipse = await registry.executeTool('ae_create_shape_layer', {
        compIdentifier: 'Comp 1',
        shapeType: 'ellipse',
        size: [300, 300]
      });
      expect(resEllipse.type).toBe('Shape');
    });

    it('ae_create_null_layer', async () => {
      const res = await registry.executeTool('ae_create_null_layer', {
        compIdentifier: 'Comp 1',
        name: 'Controller'
      });
      expect(res.type).toBe('Null');
    });

    it('ae_create_camera_layer', async () => {
      const res = await registry.executeTool('ae_create_camera_layer', {
        compIdentifier: 'Comp 1',
        name: 'Main Camera'
      });
      expect(res).toBeDefined();
    });

    it('ae_create_light_layer', async () => {
      const res = await registry.executeTool('ae_create_light_layer', {
        compIdentifier: 'Comp 1',
        name: 'Key Light'
      });
      expect(res).toBeDefined();
    });

    it('ae_create_adjustment_layer', async () => {
      const res = await registry.executeTool('ae_create_adjustment_layer', {
        compIdentifier: 'Comp 1',
        name: 'Color Grade'
      });
      expect(res).toBeDefined();
    });

    it('ae_import_footage', async () => {
      const res = await registry.executeTool('ae_import_footage', {
        filePath: 'C:/media/logo.png',
        compIdentifier: 'Comp 1'
      });
      expect(res).toBeDefined();
    });

    it('ae_modify_layer', async () => {
      const res = await registry.executeTool('ae_modify_layer', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        name: 'Renamed Layer',
        parentIndex: null,
        transform: {
          position: [500, 500],
          opacity: 80
        }
      });
      expect(res).toBeDefined();
    });

    it('ae_delete_layer', async () => {
      const res = await registry.executeTool('ae_delete_layer', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1
      });
      expect(res).toBeDefined();
    });
  });

  describe('Animation & Keyframes', () => {
    it('ae_set_property_value', async () => {
      const res = await registry.executeTool('ae_set_property_value', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Opacity'],
        value: 50
      });
      expect(res).toBeDefined();
    });

    it('ae_add_keyframe', async () => {
      const res = await registry.executeTool('ae_add_keyframe', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Position'],
        time: 1.0,
        value: [960, 540]
      });
      expect(res).toBeDefined();
    });

    it('ae_set_expression', async () => {
      const res = await registry.executeTool('ae_set_expression', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Rotation'],
        expression: 'time * 60',
        enabled: true
      });
      expect(res).toBeDefined();
    });
  });

  describe('Effects', () => {
    it('ae_add_effect', async () => {
      const res = await registry.executeTool('ae_add_effect', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        effectName: 'ADBE Gaussian Blur 2'
      });
      expect(res.success).toBe(true);
      expect(res.effectName).toBe('ADBE Gaussian Blur 2');
    });

    it('ae_set_effect_parameter', async () => {
      const res = await registry.executeTool('ae_set_effect_parameter', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        effectIdentifier: 'Gaussian Blur',
        parameterName: 'Blurriness',
        value: 40
      });
      expect(res).toBeDefined();
    });

    it('ae_remove_effect', async () => {
      const res = await registry.executeTool('ae_remove_effect', {
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        effectIdentifier: 'Gaussian Blur'
      });
      expect(res).toBeDefined();
    });
  });

  describe('Render & Frame Export', () => {
    it('ae_export_frame', async () => {
      const res = await registry.executeTool('ae_export_frame', {
        compIdentifier: 'Comp 1',
        time: 2.0,
        outputPath: 'C:/temp/frame.png'
      });
      expect(res.success).toBe(true);
    });

    it('ae_export_frame returns the finished PNG as an image', async () => {
      const fs = (await import('node:fs')).default;
      const { vi } = await import('vitest');
      const { ToolRegistry } = await import('../src/tools/registry.js');
      const iend = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
      const png = Buffer.concat([Buffer.from('\x89PNG-body'), iend]);
      let reads = 0;
      vi.spyOn(fs, 'existsSync').mockReturnValue(true);
      // first read sees a half-written file
      vi.spyOn(fs, 'readFileSync').mockImplementation(() => (++reads === 1 ? png.subarray(0, 5) : png) as any);
      const fakeCli: any = {
        mode: 'cli',
        executeScript: async () => ({ success: true, data: { success: true, outputPath: 'C:/temp/frame.png' }, bridge: 'cli' })
      };

      const res = await new ToolRegistry(fakeCli).executeTool('ae_export_frame', {
        compIdentifier: 'Comp 1',
        outputPath: 'C:/temp/frame.png'
      });
      expect(res.imageBase64).toBe(png.toString('base64'));
      expect(reads).toBeGreaterThan(1);
      vi.restoreAllMocks();
    });

    it('ae_render_queue_add', async () => {
      const res = await registry.executeTool('ae_render_queue_add', {
        compIdentifier: 'Comp 1',
        outputPath: 'C:/Exports/final.mov'
      });
      expect(res.success).toBe(true);
      expect(res.status).toBe('QUEUED');
    });

    it('ae_render_composition', async () => {
      const res = await registry.executeTool('ae_render_composition', {
        compName: 'Comp 1',
        outputPath: 'C:/Exports/final.mov',
        startFrame: 0,
        endFrame: 60
      });
      expect(res.success).toBe(true);
    });
  });

  describe('Batch Commands', () => {
    it('ae_batch_commands should execute sequential commands atomically', async () => {
      const res = await registry.executeTool('ae_batch_commands', {
        undoName: 'Batch Setup',
        commands: [
          {
            tool: 'ae_create_composition',
            args: { name: 'Batch Comp', width: 1080, height: 1920, duration: 10, frameRate: 30 }
          },
          {
            tool: 'ae_create_text_layer',
            args: { compIdentifier: 'Batch Comp', text: 'Batch Text Layer' }
          }
        ]
      });

      expect(res.success).toBe(true);
      expect(res.executedCount).toBe(2);
      expect(res.results.length).toBe(2);
    });

    it('ae_batch_commands stays small enough for Antigravity to let its agent call it', () => {
      // Antigravity declares an MCP server's smallest tools up to a budget (~3 KB); the rest cannot be called over ACP.
      const tools = registry.getToolsList();
      const size = (t: any) => JSON.stringify({ name: t.name, description: t.description, parameters: t.inputSchema }).length;
      const batch = tools.find(t => t.name === 'ae_batch_commands')!;
      expect(size(batch)).toBeLessThanOrEqual(300);
      expect(tools.filter(t => size(t) < size(batch)).reduce((sum, t) => sum + size(t), size(batch))).toBeLessThan(2600);
    });

    it('ae_batch_commands should abort cleanly on tool failure', async () => {
      const res = await registry.executeTool('ae_batch_commands', {
        undoName: 'Batch Failure',
        commands: [
          {
            tool: 'unknown_tool_xyz',
            args: {}
          },
          {
            tool: 'ae_create_text_layer',
            args: { compIdentifier: 'Comp 1', text: 'Should not run' }
          }
        ]
      });

      expect(res.success).toBe(false);
      expect(res.executedCount).toBe(1);
      expect(res.results[0].success).toBe(false);
    });
  });

  describe('Schema Validation Rejections', () => {
    it('should reject invalid tool name', async () => {
      await expect(registry.executeTool('non_existent_tool', {})).rejects.toThrow('Unknown tool');
    });

    it('should reject invalid arguments for ae_create_composition', async () => {
      await expect(
        registry.executeTool('ae_create_composition', {
          name: 'Invalid',
          width: -100 // invalid negative width
        })
      ).rejects.toThrow();
    });
  });
});
