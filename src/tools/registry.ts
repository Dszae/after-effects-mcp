import { z } from 'zod';
import { IAEBridge } from '../bridge/bridge-interface.js';
import { RenderProgressUpdate } from '../types/index.js';
import { ToolSchemas } from './schemas.js';
import * as systemHandlers from './handlers/system.js';
import * as projectHandlers from './handlers/project.js';
import * as compHandlers from './handlers/composition.js';
import * as layerHandlers from './handlers/layer.js';
import * as animHandlers from './handlers/animation.js';
import * as effectHandlers from './handlers/effects.js';
import * as renderHandlers from './handlers/render.js';
import * as batchHandlers from './handlers/batch.js';

export class ToolRegistry {
  private bridge: IAEBridge;

  constructor(bridge: IAEBridge) {
    this.bridge = bridge;
  }

  public getBridge(): IAEBridge {
    return this.bridge;
  }

  public getToolsList() {
    return Object.entries(ToolSchemas).map(([name, schema]) => {
      return {
        name,
        description: schema.description || `Tool for ${name}`,
        inputSchema: toInputSchema(schema)
      };
    });
  }

  public async executeTool(
    name: string,
    rawArgs: any = {},
    context: { onProgress?: (progress: RenderProgressUpdate) => void } = {}
  ): Promise<any> {
    const schema = (ToolSchemas as Record<string, z.ZodType>)[name];
    if (!schema) {
      throw new Error(`Unknown tool: ${name}`);
    }

    const parsed = schema.safeParse(rawArgs);
    if (!parsed.success) {
      throw new Error(`Invalid arguments for ${name}:
${z.prettifyError(parsed.error)}`);
    }
    const validatedArgs: any = parsed.data;

    switch (name) {
      // System
      case 'ae_get_system_status':
        return await systemHandlers.handleSystemStatus(this.bridge);
      case 'ae_launch_app':
        return await systemHandlers.handleLaunchApp(validatedArgs);
      case 'ae_eval_script':
        return await systemHandlers.handleEvalScript(this.bridge, validatedArgs);

      // Project
      case 'ae_get_project_info':
        return await projectHandlers.handleGetProjectInfo(this.bridge);
      case 'ae_new_project':
        return await projectHandlers.handleNewProject(this.bridge);
      case 'ae_open_project':
        return await projectHandlers.handleOpenProject(this.bridge, validatedArgs);
      case 'ae_save_project':
        return await projectHandlers.handleSaveProject(this.bridge, validatedArgs);
      case 'ae_close_project':
        return await projectHandlers.handleCloseProject(this.bridge, validatedArgs);

      // Composition
      case 'ae_list_compositions':
        return await compHandlers.handleListCompositions(this.bridge);
      case 'ae_get_composition':
        return await compHandlers.handleGetComposition(this.bridge, validatedArgs);
      case 'ae_create_composition':
        return await compHandlers.handleCreateComposition(this.bridge, validatedArgs);
      case 'ae_duplicate_composition':
        return await compHandlers.handleDuplicateComposition(this.bridge, validatedArgs);

      // Layers
      case 'ae_list_layers':
        return await layerHandlers.handleListLayers(this.bridge, validatedArgs);
      case 'ae_create_text_layer':
        return await layerHandlers.handleCreateTextLayer(this.bridge, validatedArgs);
      case 'ae_create_solid_layer':
        return await layerHandlers.handleCreateSolidLayer(this.bridge, validatedArgs);
      case 'ae_create_shape_layer':
        return await layerHandlers.handleCreateShapeLayer(this.bridge, validatedArgs);
      case 'ae_create_null_layer':
        return await layerHandlers.handleCreateNullLayer(this.bridge, validatedArgs);
      case 'ae_create_camera_layer':
        return await layerHandlers.handleCreateCameraLayer(this.bridge, validatedArgs);
      case 'ae_create_light_layer':
        return await layerHandlers.handleCreateLightLayer(this.bridge, validatedArgs);
      case 'ae_create_adjustment_layer':
        return await layerHandlers.handleCreateAdjustmentLayer(this.bridge, validatedArgs);
      case 'ae_import_footage':
        return await layerHandlers.handleImportFootage(this.bridge, validatedArgs);
      case 'ae_modify_layer':
        return await layerHandlers.handleModifyLayer(this.bridge, validatedArgs);
      case 'ae_delete_layer':
        return await layerHandlers.handleDeleteLayer(this.bridge, validatedArgs);

      // Animation
      case 'ae_set_property_value':
        return await animHandlers.handleSetPropertyValue(this.bridge, validatedArgs);
      case 'ae_add_keyframe':
        return await animHandlers.handleAddKeyframe(this.bridge, validatedArgs);
      case 'ae_set_expression':
        return await animHandlers.handleSetExpression(this.bridge, validatedArgs);

      // Effects
      case 'ae_add_effect':
        return await effectHandlers.handleAddEffect(this.bridge, validatedArgs);
      case 'ae_set_effect_parameter':
        return await effectHandlers.handleSetEffectParameter(this.bridge, validatedArgs);
      case 'ae_remove_effect':
        return await effectHandlers.handleRemoveEffect(this.bridge, validatedArgs);

      // Render
      case 'ae_export_frame':
        return await renderHandlers.handleExportFrame(this.bridge, validatedArgs);
      case 'ae_render_queue_add':
        return await renderHandlers.handleRenderQueueAdd(this.bridge, validatedArgs);
      case 'ae_render_composition':
        return await renderHandlers.handleRenderComposition(this.bridge, validatedArgs, context.onProgress);

      // Batch
      case 'ae_batch_commands':
        return await batchHandlers.handleBatchCommands(
          this.bridge,
          (tName, tArgs) => this.executeTool(tName, tArgs),
          validatedArgs
        );

      default:
        throw new Error(`Handler not implemented for tool: ${name}`);
    }
  }
}

function toInputSchema(schema: z.ZodType): Record<string, any> {
  // MCP wants a plain object schema; the $schema dialect marker only confuses some LLM APIs.
  // The description is already the tool's own; a second copy only makes the tool bigger (see ae_batch_commands).
  const { $schema: _dialect, description: _description, ...jsonSchema } = z.toJSONSchema(schema, { io: 'input' }) as Record<string, any>;
  return jsonSchema;
}
