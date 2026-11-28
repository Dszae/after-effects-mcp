import { IAEBridge } from '../bridge/bridge-interface.js';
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
        inputSchema: this.zodToJsonSchema(schema)
      };
    });
  }

  public async executeTool(name: string, rawArgs: any = {}): Promise<any> {
    const schema = (ToolSchemas as Record<string, any>)[name];
    if (!schema) {
      throw new Error(`Unknown tool: ${name}`);
    }

    const validatedArgs = schema.parse(rawArgs);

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
        return await renderHandlers.handleRenderComposition(this.bridge, validatedArgs);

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

  private zodToJsonSchema(schema: any): any {
    const shape =
      schema.shape && typeof schema.shape === 'object'
        ? schema.shape
        : typeof schema._def?.shape === 'function'
          ? schema._def.shape()
          : schema._def?.shape || {};

    const properties: Record<string, any> = {};
    const required: string[] = [];

    for (const [key, val] of Object.entries<any>(shape)) {
      properties[key] = this.describeZodField(val);
      const def = val._def || {};
      const typeName = def.typeName || def.type;
      const isOptional =
        typeName === 'optional' ||
        typeName === 'ZodOptional' ||
        typeName === 'default' ||
        typeName === 'ZodDefault';
      if (!isOptional) {
        required.push(key);
      }
    }

    return {
      type: 'object',
      properties,
      required: required.length > 0 ? required : undefined
    };
  }

  private describeZodField(field: any): any {
    if (!field) return { type: 'string' };

    const description = field.description;
    const def = field._def || {};
    const typeName = def.typeName || def.type;

    if (typeName === 'default' || typeName === 'ZodDefault') {
      const inner = def.innerType;
      const res = this.describeZodField(inner);
      return { ...res, description: description || res.description };
    }

    if (typeName === 'optional' || typeName === 'ZodOptional') {
      const inner = def.innerType;
      const res = this.describeZodField(inner);
      return { ...res, description: description || res.description };
    }

    if (typeName === 'number' || typeName === 'ZodNumber') {
      return { type: 'number', description };
    }

    if (typeName === 'boolean' || typeName === 'ZodBoolean') {
      return { type: 'boolean', description };
    }

    if (typeName === 'array' || typeName === 'ZodArray') {
      const element = def.type || def.element;
      return {
        type: 'array',
        description,
        items: element ? this.describeZodField(element) : { type: 'string' }
      };
    }

    if (typeName === 'tuple' || typeName === 'ZodTuple') {
      return {
        type: 'array',
        description,
        items: { type: 'number' }
      };
    }

    if (typeName === 'enum' || typeName === 'ZodEnum') {
      const values = def.values || (def.entries ? Object.keys(def.entries) : []);
      return {
        type: 'string',
        enum: Array.isArray(values) ? values : Object.keys(values),
        description
      };
    }

    if (typeName === 'object' || typeName === 'ZodObject') {
      return this.zodToJsonSchema(field);
    }

    if (typeName === 'union' || typeName === 'ZodUnion') {
      return {
        description: description || 'Union value'
      };
    }

    return { type: 'string', description };
  }
}
