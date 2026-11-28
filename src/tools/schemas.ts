import { z } from 'zod';

export const ToolSchemas = {
  // System
  ae_get_system_status: z.object({}).describe('Get After Effects installation, running process, and bridge status'),

  ae_launch_app: z.object({
    versionYear: z.number().optional().describe('Optional specific AE year version to launch (e.g. 2024 or 2025)')
  }).describe('Launch Adobe After Effects application if not running'),

  ae_eval_script: z.object({
    script: z.string().describe('Arbitrary ExtendScript (JSX) code to execute in After Effects'),
    undoName: z.string().optional().describe('Undo group name displayed in After Effects Ctrl+Z history')
  }).describe('Execute custom ExtendScript code with error catching and JSON serialization'),

  // Project
  ae_get_project_info: z.object({}).describe('Get active After Effects project details, item counts, and status'),

  ae_new_project: z.object({}).describe('Create a new blank After Effects project'),

  ae_open_project: z.object({
    filePath: z.string().describe('Absolute path to the .aep project file to open')
  }).describe('Open an existing After Effects .aep project file'),

  ae_save_project: z.object({
    filePath: z.string().optional().describe('Optional target path for Save As; if omitted, saves in-place')
  }).describe('Save current After Effects project'),

  ae_close_project: z.object({
    saveChanges: z.boolean().default(true).describe('Whether to save changes before closing')
  }).describe('Close active project'),

  // Composition
  ae_list_compositions: z.object({}).describe('List all compositions in the current project'),

  ae_get_composition: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID')
  }).describe('Get comprehensive hierarchy and layer details of a composition'),

  ae_create_composition: z.object({
    name: z.string().describe('Name of the composition'),
    width: z.number().int().positive().default(1920).describe('Width in pixels'),
    height: z.number().int().positive().default(1080).describe('Height in pixels'),
    pixelAspect: z.number().positive().default(1.0).describe('Pixel aspect ratio (default 1.0)'),
    duration: z.number().positive().default(10.0).describe('Duration in seconds'),
    frameRate: z.number().positive().default(30.0).describe('Frame rate (fps)'),
    bgColor: z.array(z.number().min(0).max(1)).length(3).optional().describe('Background color as [R, G, B] normalized 0-1')
  }).describe('Create a new composition with custom dimensions, duration, and framerate'),

  ae_duplicate_composition: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID to duplicate'),
    newName: z.string().optional().describe('Optional name for duplicated composition')
  }).describe('Duplicate an existing composition'),

  // Layers
  ae_list_layers: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID')
  }).describe('List all layers in a composition'),

  ae_create_text_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    text: z.string().describe('Text content to display'),
    name: z.string().optional().describe('Custom layer name'),
    fontSize: z.number().positive().optional().describe('Font size in pixels'),
    fontFamily: z.string().optional().describe('Font PostScript name or family name (e.g. "ArialMT", "Helvetica")'),
    fillColor: z.array(z.number().min(0).max(1)).length(3).optional().describe('Fill color as [R, G, B] normalized 0-1'),
    strokeColor: z.array(z.number().min(0).max(1)).length(3).optional().describe('Stroke color as [R, G, B] 0-1'),
    strokeWidth: z.number().nonnegative().optional().describe('Stroke width in pixels'),
    position: z.array(z.number()).length(2).optional().describe('2D position [X, Y] in pixels'),
    justification: z.enum(['LEFT', 'CENTER', 'RIGHT', 'FULL']).optional().describe('Text paragraph alignment'),
    tracking: z.number().optional().describe('Character tracking / kerning value')
  }).describe('Create a typography text layer with styling and positioning'),

  ae_create_solid_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().describe('Solid layer name'),
    color: z.array(z.number().min(0).max(1)).length(3).describe('Solid color as [R, G, B] normalized 0-1'),
    width: z.number().int().positive().optional().describe('Width in pixels (defaults to comp width)'),
    height: z.number().int().positive().optional().describe('Height in pixels (defaults to comp height)'),
    duration: z.number().positive().optional().describe('Duration in seconds (defaults to comp duration)')
  }).describe('Create a solid color layer'),

  ae_create_shape_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().optional().describe('Shape layer name'),
    shapeType: z.enum(['rectangle', 'ellipse']).default('rectangle').describe('Geometric shape type'),
    size: z.array(z.number().positive()).length(2).describe('Dimensions [Width, Height]'),
    fillColor: z.array(z.number().min(0).max(1)).length(3).optional().describe('Fill color [R, G, B] 0-1'),
    strokeColor: z.array(z.number().min(0).max(1)).length(3).optional().describe('Stroke color [R, G, B] 0-1'),
    strokeWidth: z.number().nonnegative().optional().describe('Stroke line width'),
    position: z.array(z.number()).length(2).optional().describe('Position [X, Y]')
  }).describe('Create a vector shape layer with fill and stroke styling'),

  ae_create_null_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().optional().describe('Null layer name'),
    duration: z.number().positive().optional().describe('Duration in seconds')
  }).describe('Create a null controller layer for parenting and rigging'),

  ae_create_camera_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().optional().describe('Camera layer name'),
    centerPoint: z.array(z.number()).length(2).optional().describe('Initial center point [X, Y]')
  }).describe('Create a 3D camera layer'),

  ae_create_light_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().optional().describe('Light layer name'),
    centerPoint: z.array(z.number()).length(2).optional().describe('Initial center point [X, Y]')
  }).describe('Create a 3D light layer'),

  ae_create_adjustment_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    name: z.string().optional().describe('Adjustment layer name')
  }).describe('Create an adjustment layer for composite grading and effects'),

  ae_import_footage: z.object({
    filePath: z.string().describe('Absolute path to video, audio, or image asset'),
    compIdentifier: z.union([z.string(), z.number()]).optional().describe('Optional composition to add footage into as a layer')
  }).describe('Import media footage into the project and optionally insert it into a composition'),

  ae_modify_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index (1-based)'),
    name: z.string().optional().describe('Rename layer'),
    enabled: z.boolean().optional().describe('Visibility toggle'),
    locked: z.boolean().optional().describe('Lock layer toggle'),
    is3D: z.boolean().optional().describe('Enable 3D layer switch'),
    parentIndex: z.number().nullable().optional().describe('Parent layer index (1-based, or null to unparent)'),
    inPoint: z.number().optional().describe('In point time in seconds'),
    outPoint: z.number().optional().describe('Out point time in seconds'),
    startTime: z.number().optional().describe('Layer start time on the timeline in seconds'),
    transform: z.object({
      position: z.array(z.number()).optional().describe('Position [X, Y] or [X, Y, Z]'),
      scale: z.array(z.number()).optional().describe('Scale [X, Y] or [X, Y, Z] in percent'),
      rotation: z.number().optional().describe('2D Rotation in degrees'),
      opacity: z.number().min(0).max(100).optional().describe('Opacity 0-100%'),
      anchorPoint: z.array(z.number()).optional().describe('Anchor Point [X, Y] or [X, Y, Z]')
    }).optional().describe('Transform properties to update')
  }).describe('Modify layer transforms, timing, visibility, and parenting'),

  ae_delete_layer: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index (1-based) to remove')
  }).describe('Delete a layer from a composition'),

  // Animation & Properties
  ae_set_property_value: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    propertyPath: z.array(z.string()).describe('Property hierarchy, e.g. ["Transform", "Opacity"] or ["Transform", "Position"]'),
    value: z.any().describe('Static property value (number, array, etc.)')
  }).describe('Set a value on any layer property. If the property is already keyframed, a keyframe is set at the current time instead.'),

  ae_add_keyframe: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    propertyPath: z.array(z.string()).describe('Property path, e.g. ["Transform", "Position"]'),
    time: z.number().nonnegative().describe('Time in seconds where keyframe will be placed'),
    value: z.any().describe('Keyframe value at this timestamp')
  }).describe('Add an animation keyframe at a specific timestamp'),

  ae_set_expression: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    propertyPath: z.array(z.string()).describe('Property path, e.g. ["Transform", "Position"]'),
    expression: z.string().describe('ExtendScript expression (e.g. "wiggle(3, 25)", "time * 90", "loopOut(\'cycle\')")'),
    enabled: z.boolean().optional().describe('Enable or disable expression')
  }).describe('Set or update an After Effects expression on any layer property'),

  // Effects
  ae_add_effect: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    effectName: z.string().describe('Effect match name or display name (e.g. "ADBE Gaussian Blur 2", "Drop Shadow", "Glow")')
  }).describe('Apply an effect to a layer'),

  ae_set_effect_parameter: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    effectIdentifier: z.union([z.string(), z.number()]).describe('Effect name or index (1-based)'),
    parameterName: z.string().describe('Name of parameter to change (e.g. "Blurriness", "Direction", "Opacity")'),
    value: z.any().describe('Parameter value')
  }).describe('Set parameter value of an applied effect'),

  ae_remove_effect: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    layerIdentifier: z.union([z.string(), z.number()]).describe('Layer name or index'),
    effectIdentifier: z.union([z.string(), z.number()]).describe('Effect name or index to remove')
  }).describe('Remove an effect from a layer'),

  // Rendering & Visuals
  ae_export_frame: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    time: z.number().optional().describe('Time in seconds to snapshot (defaults to current time indicator)'),
    outputPath: z.string().describe('Target file path for output PNG image')
  }).describe('Export a single composition frame as a PNG and return it as an image so you can see the result'),

  ae_render_queue_add: z.object({
    compIdentifier: z.union([z.string(), z.number()]).describe('Composition name or ID'),
    outputPath: z.string().describe('Output file path for rendered video (e.g. .mp4 or .mov)'),
    renderSettingsTemplate: z.string().optional().describe('Optional Render Settings template name'),
    outputModuleTemplate: z.string().optional().describe('Optional Output Module template name (e.g. "High Quality")')
  }).describe('Add a composition to the After Effects Render Queue'),

  ae_render_composition: z.object({
    projectPath: z.string().optional().describe('Path to .aep project file; if omitted, renders the saved file of the open project'),
    compName: z.string().describe('Composition name to render'),
    outputPath: z.string().describe('Output file path (e.g. "C:/Exports/final.mov"). The output module decides the format, so AE may change the extension; the result has the real path.'),
    startFrame: z.number().int().optional().describe('First frame to render'),
    endFrame: z.number().int().optional().describe('Last frame to render'),
    renderSettingsTemplate: z.string().optional().describe('Render Settings template name (e.g. "Best Settings")'),
    outputModuleTemplate: z.string().optional().describe('Output Module template name (e.g. "High Quality", "TIFF Sequence with Alpha")')
  }).describe('Render a composition in the background with aerender, reporting frame progress'),

  // Batch
  ae_batch_commands: z.object({
    commands: z.array(
      z.object({
        tool: z.string().describe('Tool name to execute, e.g. "ae_create_text_layer"'),
        args: z.record(z.string(), z.any()).describe('Arguments for the tool')
      })
    ).describe('Ordered array of tool calls to execute sequentially')
  }).describe('Run several tools in order in one call, stopping at the first failure. Each step is its own undo step in After Effects.')
};
