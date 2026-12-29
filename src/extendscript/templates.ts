/**
 * ExtendScript code generator for After Effects automation.
 */

export const ExtendScriptTemplates = {
  // Project Scripts
  getProjectInfo(): string {
    return `
      if (!app.project) {
        return {
          isOpen: false,
          filePath: null,
          fileName: null,
          dirty: false,
          bitsPerChannel: 8,
          timeDisplayType: "TIMECODE",
          totalItems: 0,
          compositionsCount: 0,
          footageCount: 0,
          folderCount: 0
        };
      }

      var numComps = 0;
      var numFootage = 0;
      var numFolders = 0;

      for (var i = 1; i <= app.project.numItems; i++) {
        var item = app.project.item(i);
        if (item instanceof CompItem) numComps++;
        else if (item instanceof FootageItem) numFootage++;
        else if (item instanceof FolderItem) numFolders++;
      }

      return {
        isOpen: true,
        filePath: app.project.file ? app.project.file.fsName : null,
        fileName: app.project.file ? app.project.file.name : "Untitled Project",
        dirty: app.project.dirty,
        bitsPerChannel: app.project.bitsPerChannel || 8,
        timeDisplayType: (app.project.timeDisplayType === TimeDisplayType.FRAMES) ? "FRAMES" : "TIMECODE",
        totalItems: app.project.numItems,
        compositionsCount: numComps,
        footageCount: numFootage,
        folderCount: numFolders
      };
    `;
  },

  newProject(): string {
    return `
      // Checking first avoids AE's modal save prompt, which would freeze AE until someone clicks it.
      if (app.project && app.project.dirty) {
        throw new Error("The open project has unsaved changes. Save them with ae_save_project, or discard them with ae_close_project (saveChanges: false), then try again.");
      }
      if (!app.newProject()) {
        throw new Error("New project was cancelled in After Effects (the save-changes prompt was dismissed).");
      }
      return { success: true, message: "New project created" };
    `;
  },

  openProject(filePath: string): string {
    const escaped = JSON.stringify(filePath);
    return `
      var targetFile = new File(${escaped});
      if (!targetFile.exists) {
        throw new Error("Project file does not exist: " + ${escaped});
      }
      if (app.project && app.project.dirty) {
        throw new Error("The open project has unsaved changes. Save them with ae_save_project, or discard them with ae_close_project (saveChanges: false), then try again.");
      }
      app.open(targetFile);
      return {
        success: true,
        filePath: app.project.file ? app.project.file.fsName : ${escaped},
        fileName: app.project.file ? app.project.file.name : targetFile.name
      };
    `;
  },

  saveProject(filePath?: string): string {
    if (filePath) {
      const escaped = JSON.stringify(filePath);
      return `
        var saveFile = new File(${escaped});
        app.project.save(saveFile);
        return {
          success: true,
          filePath: app.project.file ? app.project.file.fsName : ${escaped}
        };
      `;
    }
    return `
      if (!app.project.file) {
        throw new Error("Project has never been saved. Please provide a filePath.");
      }
      app.project.save();
      return {
        success: true,
        filePath: app.project.file.fsName
      };
    `;
  },

  closeProject(saveChanges: boolean = true): string {
    return `
      if (${saveChanges} && app.project.dirty && !app.project.file) {
        throw new Error("This project has never been saved, so closing would open a Save As dialog. Save it with ae_save_project (filePath) first, or close with saveChanges: false to discard it.");
      }
      var closeOption = ${saveChanges} ? CloseOptions.SAVE_CHANGES : CloseOptions.DO_NOT_SAVE_CHANGES;
      app.project.close(closeOption);
      return { success: true, message: "Project closed" };
    `;
  },

  // Composition Scripts
  listCompositions(): string {
    return `
      var comps = [];
      if (app.project) {
        for (var i = 1; i <= app.project.numItems; i++) {
          var item = app.project.item(i);
          if (item instanceof CompItem) {
            comps.push({
              id: item.id,
              name: item.name,
              width: item.width,
              height: item.height,
              pixelAspect: item.pixelAspect,
              frameRate: item.frameRate,
              duration: item.duration,
              workAreaStart: item.workAreaStart,
              workAreaDuration: item.workAreaDuration,
              bgColor: item.bgColor,
              layersCount: item.numLayers
            });
          }
        }
      }
      return comps;
    `;
  },

  getComposition(compIdentifier: string | number): string {
    const isId = typeof compIdentifier === 'number';
    return `
      var targetComp = null;
      var identifier = ${JSON.stringify(compIdentifier)};

      for (var i = 1; i <= app.project.numItems; i++) {
        var item = app.project.item(i);
        if (item instanceof CompItem) {
          if (${isId} && item.id === identifier) {
            targetComp = item;
            break;
          } else if (!${isId} && item.name === identifier) {
            targetComp = item;
            break;
          }
        }
      }

      if (!targetComp) {
        throw new Error("Composition not found: " + identifier);
      }

      var layers = [];
      for (var j = 1; j <= targetComp.numLayers; j++) {
        var layer = targetComp.layer(j);
        var layerType = "Footage";
        if (layer instanceof TextLayer) layerType = "Text";
        else if (layer instanceof ShapeLayer) layerType = "Shape";
        else if (layer instanceof CameraLayer) layerType = "Camera";
        else if (layer instanceof LightLayer) layerType = "Light";
        else if (layer.nullLayer) layerType = "Null";
        else if (layer.adjustmentLayer) layerType = "Adjustment";
        else if (layer.source && layer.source.mainSource instanceof SolidSource) layerType = "Solid";

        var transform = {};
        try {
          if (layer.property("Transform")) {
            var t = layer.property("Transform");
            if (t.property("Anchor Point")) transform.anchorPoint = t.property("Anchor Point").value;
            if (t.property("Position")) transform.position = t.property("Position").value;
            if (t.property("Scale")) transform.scale = t.property("Scale").value;
            if (t.property("Rotation")) transform.rotation = t.property("Rotation").value;
            if (t.property("Opacity")) transform.opacity = t.property("Opacity").value;
          }
        } catch(e) {}

        var textData = null;
        if (layerType === "Text") {
          try {
            var textProp = layer.property("Source Text");
            if (textProp && textProp.value) {
              var doc = textProp.value;
              textData = {
                text: doc.text,
                fontSize: doc.fontSize,
                fontFamily: doc.font,
                justification: (doc.justification === ParagraphJustification.CENTER_JUSTIFY) ? "CENTER" :
                               (doc.justification === ParagraphJustification.RIGHT_JUSTIFY) ? "RIGHT" : "LEFT"
              };
            }
          } catch(e) {}
        }

        layers.push({
          index: layer.index,
          name: layer.name,
          type: layerType,
          enabled: layer.enabled,
          locked: layer.locked,
          solo: layer.solo,
          shy: layer.shy,
          is3D: layer.threeDLayer,
          hasAudio: layer.hasAudio,
          inPoint: layer.inPoint,
          outPoint: layer.outPoint,
          startTime: layer.startTime,
          parentIndex: layer.parent ? layer.parent.index : null,
          transform: transform,
          textData: textData
        });
      }

      return {
        id: targetComp.id,
        name: targetComp.name,
        width: targetComp.width,
        height: targetComp.height,
        pixelAspect: targetComp.pixelAspect,
        frameRate: targetComp.frameRate,
        duration: targetComp.duration,
        workAreaStart: targetComp.workAreaStart,
        workAreaDuration: targetComp.workAreaDuration,
        bgColor: targetComp.bgColor,
        layers: layers
      };
    `;
  },

  createComposition(params: {
    name: string;
    width: number;
    height: number;
    pixelAspect?: number;
    duration: number;
    frameRate: number;
    bgColor?: number[];
  }): string {
    const name = JSON.stringify(params.name);
    const pixelAspect = params.pixelAspect || 1.0;
    const bgColor = params.bgColor ? JSON.stringify(params.bgColor) : '[0, 0, 0]';

    return `
      if (!app.project) {
        app.newProject();
      }
      var newComp = app.project.items.addComp(
        ${name},
        ${params.width},
        ${params.height},
        ${pixelAspect},
        ${params.duration},
        ${params.frameRate}
      );
      newComp.bgColor = ${bgColor};

      return {
        id: newComp.id,
        name: newComp.name,
        width: newComp.width,
        height: newComp.height,
        frameRate: newComp.frameRate,
        duration: newComp.duration
      };
    `;
  },

  duplicateComposition(compIdentifier: string | number, newName?: string): string {
    const isId = typeof compIdentifier === 'number';
    const newNameStr = newName ? JSON.stringify(newName) : 'null';
    return `
      var targetComp = null;
      var identifier = ${JSON.stringify(compIdentifier)};

      for (var i = 1; i <= app.project.numItems; i++) {
        var item = app.project.item(i);
        if (item instanceof CompItem) {
          if (${isId} && item.id === identifier) {
            targetComp = item;
            break;
          } else if (!${isId} && item.name === identifier) {
            targetComp = item;
            break;
          }
        }
      }

      if (!targetComp) {
        throw new Error("Composition not found: " + identifier);
      }

      var dup = targetComp.duplicate();
      if (${newNameStr} !== null) {
        dup.name = ${newNameStr};
      }

      return {
        id: dup.id,
        name: dup.name,
        width: dup.width,
        height: dup.height,
        frameRate: dup.frameRate,
        duration: dup.duration
      };
    `;
  },

  // Layer Scripts
  createTextLayer(params: {
    compIdentifier: string | number;
    text: string;
    name?: string;
    fontSize?: number;
    fontFamily?: string;
    fillColor?: number[]; // [r, g, b] 0-1
    strokeColor?: number[];
    strokeWidth?: number;
    position?: number[];
    justification?: 'LEFT' | 'CENTER' | 'RIGHT' | 'FULL';
    tracking?: number;
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const textStr = JSON.stringify(params.text);
    const layerName = params.name ? JSON.stringify(params.name) : 'null';
    const position = params.position ? JSON.stringify(params.position) : 'null';
    const fontSize = params.fontSize || 48;
    const fontFamily = params.fontFamily ? JSON.stringify(params.fontFamily) : 'null';
    const fillColor = params.fillColor ? JSON.stringify(params.fillColor) : 'null';
    const strokeColor = params.strokeColor ? JSON.stringify(params.strokeColor) : 'null';
    const strokeWidth = params.strokeWidth ?? 2;
    const tracking = params.tracking || 0;
    const justification = params.justification || 'LEFT';

    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var layer = comp.layers.addText(${textStr});
      if (${layerName} !== null) {
        layer.name = ${layerName};
      }

      var textProp = layer.property("Source Text");
      var doc = textProp.value;
      doc.text = ${textStr};
      doc.fontSize = ${fontSize};
      if (${fontFamily} !== null) {
        doc.font = ${fontFamily};
      }
      if (${fillColor} !== null) {
        doc.fillColor = ${fillColor};
        doc.applyFill = true;
      }
      if (${strokeColor} !== null) {
        doc.strokeColor = ${strokeColor};
        doc.strokeWidth = ${strokeWidth};
        doc.applyStroke = true;
      }
      if (${tracking} !== 0) {
        doc.tracking = ${tracking};
      }

      if ("${justification}" === "CENTER") {
        doc.justification = ParagraphJustification.CENTER_JUSTIFY;
      } else if ("${justification}" === "RIGHT") {
        doc.justification = ParagraphJustification.RIGHT_JUSTIFY;
      } else if ("${justification}" === "FULL") {
        doc.justification = ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT;
      } else {
        doc.justification = ParagraphJustification.LEFT_JUSTIFY;
      }

      textProp.setValue(doc);

      if (${position} !== null) {
        layer.property("Transform").property("Position").setValue(${position});
      }

      return {
        index: layer.index,
        name: layer.name,
        type: "Text",
        text: doc.text,
        position: layer.property("Transform").property("Position").value
      };
    `;
  },

  createSolidLayer(params: {
    compIdentifier: string | number;
    name: string;
    color: number[]; // [r, g, b] 0-1
    width?: number;
    height?: number;
    duration?: number;
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = JSON.stringify(params.name);
    const color = JSON.stringify(params.color);

    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var w = ${params.width ?? 'comp.width'};
      var h = ${params.height ?? 'comp.height'};
      var d = ${params.duration ?? 'comp.duration'};

      var solid = comp.layers.addSolid(${color}, ${name}, w, h, comp.pixelAspect, d);

      return {
        index: solid.index,
        name: solid.name,
        type: "Solid",
        width: w,
        height: h,
        color: ${color}
      };
    `;
  },

  createShapeLayer(params: {
    compIdentifier: string | number;
    name?: string;
    shapeType: 'rectangle' | 'ellipse';
    size: [number, number];
    fillColor?: number[];
    strokeColor?: number[];
    strokeWidth?: number;
    position?: number[];
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = params.name ? JSON.stringify(params.name) : '"Shape Layer"';
    const size = JSON.stringify(params.size);
    const fillColor = params.fillColor ? JSON.stringify(params.fillColor) : 'null';
    const strokeColor = params.strokeColor ? JSON.stringify(params.strokeColor) : 'null';
    const strokeWidth = params.strokeWidth ?? 2;
    const position = params.position ? JSON.stringify(params.position) : 'null';

    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var shapeLayer = comp.layers.addShape();
      shapeLayer.name = ${name};

      var contents = shapeLayer.property("Contents");
      var shapeGroup = contents.addProperty("ADBE Vector Group");
      var groupContents = shapeGroup.property("Contents");

      var shapePath;
      if ("${params.shapeType}" === "ellipse") {
        shapePath = groupContents.addProperty("ADBE Vector Shape - Ellipse");
        shapePath.property("ADBE Vector Ellipse Size").setValue(${size});
      } else {
        shapePath = groupContents.addProperty("ADBE Vector Shape - Rect");
        shapePath.property("ADBE Vector Rect Size").setValue(${size});
      }

      if (${fillColor} !== null) {
        var fill = groupContents.addProperty("ADBE Vector Graphic - Fill");
        fill.property("ADBE Vector Fill Color").setValue(${fillColor});
      }

      if (${strokeColor} !== null) {
        var stroke = groupContents.addProperty("ADBE Vector Graphic - Stroke");
        stroke.property("ADBE Vector Stroke Color").setValue(${strokeColor});
        stroke.property("ADBE Vector Stroke Width").setValue(${strokeWidth});
      }

      if (${position} !== null) {
        shapeLayer.property("Transform").property("Position").setValue(${position});
      }

      return {
        index: shapeLayer.index,
        name: shapeLayer.name,
        type: "Shape",
        shapeType: "${params.shapeType}",
        size: ${size}
      };
    `;
  },

  createNullLayer(params: {
    compIdentifier: string | number;
    name?: string;
    duration?: number;
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = params.name ? JSON.stringify(params.name) : '"Null Controller"';
    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var nullLayer = comp.layers.addNull(${params.duration ?? 'comp.duration'});
      nullLayer.name = ${name};

      return {
        index: nullLayer.index,
        name: nullLayer.name,
        type: "Null"
      };
    `;
  },

  createCameraLayer(params: {
    compIdentifier: string | number;
    name?: string;
    centerPoint?: [number, number];
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = params.name ? JSON.stringify(params.name) : '"Camera"';
    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var center = ${params.centerPoint ? JSON.stringify(params.centerPoint) : '[comp.width / 2, comp.height / 2]'};
      var camera = comp.layers.addCamera(${name}, center);

      return {
        index: camera.index,
        name: camera.name,
        type: "Camera"
      };
    `;
  },

  createLightLayer(params: {
    compIdentifier: string | number;
    name?: string;
    centerPoint?: [number, number];
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = params.name ? JSON.stringify(params.name) : '"Light"';
    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var center = ${params.centerPoint ? JSON.stringify(params.centerPoint) : '[comp.width / 2, comp.height / 2]'};
      var light = comp.layers.addLight(${name}, center);

      return {
        index: light.index,
        name: light.name,
        type: "Light"
      };
    `;
  },

  createAdjustmentLayer(params: {
    compIdentifier: string | number;
    name?: string;
  }): string {
    const isId = typeof params.compIdentifier === 'number';
    const name = params.name ? JSON.stringify(params.name) : '"Adjustment Layer"';
    return `
      var comp = null;
      var identifier = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + identifier);

      var adj = comp.layers.addSolid([1, 1, 1], ${name}, comp.width, comp.height, comp.pixelAspect, comp.duration);
      adj.adjustmentLayer = true;

      return {
        index: adj.index,
        name: adj.name,
        type: "Adjustment"
      };
    `;
  },

  importFootage(params: {
    filePath: string;
    compIdentifier?: string | number;
  }): string {
    const escaped = JSON.stringify(params.filePath);
    const hasComp = params.compIdentifier !== undefined;
    const isId = typeof params.compIdentifier === 'number';
    return `
      var file = new File(${escaped});
      if (!file.exists) throw new Error("Media file does not exist: " + ${escaped});

      var importOptions = new ImportOptions(file);
      var footage = app.project.importFile(importOptions);

      var layerInfo = null;
      if (${hasComp}) {
        var comp = null;
        var identifier = ${JSON.stringify(params.compIdentifier)};
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof CompItem && (${isId} ? it.id === identifier : it.name === identifier)) {
            comp = it;
            break;
          }
        }
        if (!comp) throw new Error("Footage imported, but composition not found: " + identifier);
        {
          var layer = comp.layers.add(footage);
          layerInfo = {
            index: layer.index,
            name: layer.name
          };
        }
      }

      return {
        footageId: footage.id,
        name: footage.name,
        width: footage.width,
        height: footage.height,
        duration: footage.duration,
        layer: layerInfo
      };
    `;
  },

  modifyLayer(params: {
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
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    const isLayerIdx = typeof params.layerIdentifier === 'number';

    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = null;
      var lId = ${JSON.stringify(params.layerIdentifier)};
      if (${isLayerIdx}) {
        layer = comp.layer(lId);
      } else {
        layer = comp.layer(lId);
      }
      if (!layer) throw new Error("Layer not found: " + lId);

      ${params.name !== undefined ? `layer.name = ${JSON.stringify(params.name)};` : ''}
      ${params.enabled !== undefined ? `layer.enabled = ${params.enabled};` : ''}
      ${params.locked !== undefined ? `layer.locked = ${params.locked};` : ''}
      ${params.is3D !== undefined ? `layer.threeDLayer = ${params.is3D};` : ''}
      ${params.inPoint !== undefined ? `layer.inPoint = ${params.inPoint};` : ''}
      ${params.outPoint !== undefined ? `layer.outPoint = ${params.outPoint};` : ''}
      ${params.startTime !== undefined ? `layer.startTime = ${params.startTime};` : ''}

      ${
        params.parentIndex !== undefined
          ? params.parentIndex === null
            ? `layer.parent = null;`
            : `layer.parent = comp.layer(${params.parentIndex});`
          : ''
      }

      // setValue() throws on keyframed properties; key the current time instead.
      function setOrKey(prop, v) {
        if (prop.numKeys > 0) prop.setValueAtTime(comp.time, v); else prop.setValue(v);
      }
      var t = layer.property("Transform");
      if (t) {
        ${params.transform?.position !== undefined ? `setOrKey(t.property("Position"), ${JSON.stringify(params.transform.position)});` : ''}
        ${params.transform?.scale !== undefined ? `setOrKey(t.property("Scale"), ${JSON.stringify(params.transform.scale)});` : ''}
        ${params.transform?.rotation !== undefined ? `setOrKey(t.property("Rotation"), ${params.transform.rotation});` : ''}
        ${params.transform?.opacity !== undefined ? `setOrKey(t.property("Opacity"), ${params.transform.opacity});` : ''}
        ${params.transform?.anchorPoint !== undefined ? `setOrKey(t.property("Anchor Point"), ${JSON.stringify(params.transform.anchorPoint)});` : ''}
      }

      return {
        index: layer.index,
        name: layer.name,
        enabled: layer.enabled,
        locked: layer.locked
      };
    `;
  },

  deleteLayer(compIdentifier: string | number, layerIdentifier: string | number): string {
    const isCompId = typeof compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(layerIdentifier)});

      var deletedName = layer.name;
      layer.remove();

      return {
        success: true,
        deletedLayer: deletedName
      };
    `;
  },

  // Animation, Keyframes & Expressions
  setPropertyValue(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[]; // e.g. ["Transform", "Opacity"] or ["Effects", "Fast Blur", "Blurriness"]
    value: any;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var propPath = ${JSON.stringify(params.propertyPath)};
      var currentProp = layer;
      for (var p = 0; p < propPath.length; p++) {
        currentProp = currentProp.property(propPath[p]);
        if (!currentProp) throw new Error("Property not found in path: " + propPath[p]);
      }

      var keyframed = currentProp.numKeys > 0;
      if (keyframed) {
        currentProp.setValueAtTime(comp.time, ${JSON.stringify(params.value)});
      } else {
        currentProp.setValue(${JSON.stringify(params.value)});
      }

      return {
        success: true,
        propertyPath: propPath,
        value: keyframed ? currentProp.valueAtTime(comp.time, false) : currentProp.value,
        keyframedAtTime: keyframed ? comp.time : null
      };
    `;
  },

  addKeyframe(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[];
    time: number;
    value: any;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var propPath = ${JSON.stringify(params.propertyPath)};
      var currentProp = layer;
      for (var p = 0; p < propPath.length; p++) {
        currentProp = currentProp.property(propPath[p]);
        if (!currentProp) throw new Error("Property not found in path: " + propPath[p]);
      }

      currentProp.setValueAtTime(${params.time}, ${JSON.stringify(params.value)});

      return {
        success: true,
        time: ${params.time},
        numKeys: currentProp.numKeys
      };
    `;
  },

  setExpression(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    propertyPath: string[];
    expression: string;
    enabled?: boolean;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var propPath = ${JSON.stringify(params.propertyPath)};
      var currentProp = layer;
      for (var p = 0; p < propPath.length; p++) {
        currentProp = currentProp.property(propPath[p]);
        if (!currentProp) throw new Error("Property not found in path: " + propPath[p]);
      }

      currentProp.expression = ${JSON.stringify(params.expression)};
      if (${params.enabled !== undefined}) {
        currentProp.expressionEnabled = ${params.enabled};
      }

      return {
        success: true,
        expression: currentProp.expression,
        expressionEnabled: currentProp.expressionEnabled,
        expressionError: currentProp.expressionError || null
      };
    `;
  },

  // Effects Scripts
  addEffect(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectName: string; // e.g. "ADBE Gaussian Blur 2" or "Gaussian Blur"
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var effectsGroup = layer.property("Effects");
      var effect = effectsGroup.addProperty(${JSON.stringify(params.effectName)});

      return {
        success: true,
        effectIndex: effect.propertyIndex,
        effectName: effect.name,
        matchName: effect.matchName
      };
    `;
  },

  setEffectParameter(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectIdentifier: string | number;
    parameterName: string;
    value: any;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var effectsGroup = layer.property("Effects");
      var effect = effectsGroup.property(${JSON.stringify(params.effectIdentifier)});
      if (!effect) throw new Error("Effect not found: " + ${JSON.stringify(params.effectIdentifier)});

      var param = effect.property(${JSON.stringify(params.parameterName)});
      if (!param) throw new Error("Parameter not found: " + ${JSON.stringify(params.parameterName)});

      var keyframed = param.numKeys > 0;
      if (keyframed) {
        param.setValueAtTime(comp.time, ${JSON.stringify(params.value)});
      } else {
        param.setValue(${JSON.stringify(params.value)});
      }

      return {
        success: true,
        effect: effect.name,
        parameter: param.name,
        value: keyframed ? param.valueAtTime(comp.time, false) : param.value,
        keyframedAtTime: keyframed ? comp.time : null
      };
    `;
  },

  removeEffect(params: {
    compIdentifier: string | number;
    layerIdentifier: string | number;
    effectIdentifier: string | number;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var layer = comp.layer(${JSON.stringify(params.layerIdentifier)});
      if (!layer) throw new Error("Layer not found: " + ${JSON.stringify(params.layerIdentifier)});

      var effectsGroup = layer.property("Effects");
      var effect = effectsGroup.property(${JSON.stringify(params.effectIdentifier)});
      if (!effect) throw new Error("Effect not found: " + ${JSON.stringify(params.effectIdentifier)});

      var effName = effect.name;
      effect.remove();

      return {
        success: true,
        removedEffect: effName
      };
    `;
  },

  // Export Frame (Multimodal visual inspection)
  exportFrame(params: {
    compIdentifier: string | number;
    time?: number;
    outputPath: string;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var time = ${params.time !== undefined ? params.time : 'comp.time'};
      var outFile = new File(${JSON.stringify(params.outputPath)});

      // saveFrameToPng is available in AE 14+
      comp.saveFrameToPng(time, outFile);

      return {
        success: true,
        outputPath: outFile.fsName,
        time: time,
        width: comp.width,
        height: comp.height
      };
    `;
  },

  // Render Queue Addition
  renderQueueAdd(params: {
    compIdentifier: string | number;
    outputPath: string;
    renderSettingsTemplate?: string;
    outputModuleTemplate?: string;
  }): string {
    const isCompId = typeof params.compIdentifier === 'number';
    return `
      var comp = null;
      var cId = ${JSON.stringify(params.compIdentifier)};
      for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (${isCompId} ? it.id === cId : it.name === cId)) {
          comp = it;
          break;
        }
      }
      if (!comp) throw new Error("Composition not found: " + cId);

      var rqItem = app.project.renderQueue.items.add(comp);

      // Don't leave an item queued with the wrong settings.
      function applyOrRemove(target, template, kind) {
        try {
          target.applyTemplate(template);
        } catch (e) {
          rqItem.remove();
          throw new Error(kind + " template could not be applied: " + template + " (" + e.message + ")");
        }
      }

      ${params.renderSettingsTemplate ? `applyOrRemove(rqItem, ${JSON.stringify(params.renderSettingsTemplate)}, "Render settings");` : ''}

      var om = rqItem.outputModule(1);
      ${params.outputModuleTemplate ? `applyOrRemove(om, ${JSON.stringify(params.outputModuleTemplate)}, "Output module");` : ''}
      om.file = new File(${JSON.stringify(params.outputPath)});

      return {
        success: true,
        queueIndex: app.project.renderQueue.numItems,
        compName: comp.name,
        outputPath: om.file.fsName,
        status: "QUEUED"
      };
    `;
  }
};
