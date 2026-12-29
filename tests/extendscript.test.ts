import { describe, it, expect } from 'vitest';
import { wrapExtendScript, EXTENDSCRIPT_POLYFILLS } from '../src/extendscript/polyfills.js';
import { ExtendScriptTemplates } from '../src/extendscript/templates.js';

describe('ExtendScript Engine & Polyfills', () => {
  it('should include JSON2 polyfills in wrapped code', () => {
    const wrapped = wrapExtendScript('return 42;');
    expect(wrapped).toContain('JSON = {}');
    expect(wrapped).toContain('app.beginUndoGroup');
    expect(wrapped).toContain('app.endUndoGroup');
    expect(wrapped).toContain('try {');
    expect(wrapped).toContain('catch (err)');
  });

  it('should support custom undoGroupName and outputPath', () => {
    const wrapped = wrapExtendScript('return "test";', {
      undoGroupName: 'Custom Action',
      outputPath: 'C:/temp/out.json'
    });
    expect(wrapped).toContain('"Custom Action"');
    expect(wrapped).toContain('"C:/temp/out.json"');
  });

  describe('ExtendScriptTemplates', () => {
    it('should generate getProjectInfo script', () => {
      const code = ExtendScriptTemplates.getProjectInfo();
      expect(code).toContain('app.project');
      expect(code).toContain('CompItem');
      expect(code).toContain('FootageItem');
    });

    it('should generate newProject script', () => {
      const code = ExtendScriptTemplates.newProject();
      expect(code).toContain('app.newProject()');
    });

    it('should generate openProject script with path check', () => {
      const code = ExtendScriptTemplates.openProject('C:\\test.aep');
      expect(code).toContain('new File(');
      expect(code).toContain('app.open(');
    });

    it('should generate saveProject script', () => {
      const codeWithoutPath = ExtendScriptTemplates.saveProject();
      expect(codeWithoutPath).toContain('app.project.save()');

      const codeWithPath = ExtendScriptTemplates.saveProject('C:\\new.aep');
      expect(codeWithPath).toContain('app.project.save(saveFile)');
    });

    it('should generate closeProject script', () => {
      const code = ExtendScriptTemplates.closeProject(false);
      expect(code).toContain('CloseOptions.DO_NOT_SAVE_CHANGES');

      const codeSave = ExtendScriptTemplates.closeProject(true);
      expect(codeSave).toContain('CloseOptions.SAVE_CHANGES');
    });

    it('should generate listCompositions script', () => {
      const code = ExtendScriptTemplates.listCompositions();
      expect(code).toContain('app.project.item(i)');
      expect(code).toContain('comps.push');
    });

    it('should generate createComposition script', () => {
      const code = ExtendScriptTemplates.createComposition({
        name: 'MainComp',
        width: 1920,
        height: 1080,
        pixelAspect: 1.0,
        duration: 15,
        frameRate: 60,
        bgColor: [0.1, 0.1, 0.2]
      });
      expect(code).toContain('MainComp');
      expect(code).toContain('1920');
      expect(code).toContain('1080');
      expect(code).toContain('15');
      expect(code).toContain('60');
      expect(code).toContain('[0.1,0.1,0.2]');
    });

    it('should generate createTextLayer script with typography options', () => {
      const code = ExtendScriptTemplates.createTextLayer({
        compIdentifier: 'Comp 1',
        text: 'Antigravity Motion',
        fontSize: 72,
        fontFamily: 'Montserrat-Bold',
        fillColor: [1, 1, 1],
        justification: 'CENTER',
        tracking: 50
      });
      expect(code).toContain('Antigravity Motion');
      expect(code).toContain('72');
      expect(code).toContain('Montserrat-Bold');
      expect(code).toContain('CENTER_JUSTIFY');
      expect(code).toContain('50');
    });

    it('should generate createShapeLayer script', () => {
      const rectCode = ExtendScriptTemplates.createShapeLayer({
        compIdentifier: 1,
        shapeType: 'rectangle',
        size: [500, 300],
        fillColor: [1, 0, 0]
      });
      expect(rectCode).toContain('ADBE Vector Shape - Rect');

      const ellipseCode = ExtendScriptTemplates.createShapeLayer({
        compIdentifier: 1,
        shapeType: 'ellipse',
        size: [200, 200]
      });
      expect(ellipseCode).toContain('ADBE Vector Shape - Ellipse');
    });

    it('should generate animation and keyframe scripts', () => {
      const valCode = ExtendScriptTemplates.setPropertyValue({
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Opacity'],
        value: 75
      });
      expect(valCode).toContain('setValue(75)');

      const keyCode = ExtendScriptTemplates.addKeyframe({
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Position'],
        time: 2.5,
        value: [960, 540]
      });
      expect(keyCode).toContain('setValueAtTime(2.5, [960,540])');

      const exprCode = ExtendScriptTemplates.setExpression({
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        propertyPath: ['Transform', 'Rotation'],
        expression: 'time * 45',
        enabled: true
      });
      expect(exprCode).toContain('expression = "time * 45"');
    });

    it('should generate effect manipulation scripts', () => {
      const addCode = ExtendScriptTemplates.addEffect({
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        effectName: 'ADBE Gaussian Blur 2'
      });
      expect(addCode).toContain('ADBE Gaussian Blur 2');

      const setParamCode = ExtendScriptTemplates.setEffectParameter({
        compIdentifier: 'Comp 1',
        layerIdentifier: 1,
        effectIdentifier: 'Gaussian Blur',
        parameterName: 'Blurriness',
        value: 25
      });
      expect(setParamCode).toContain('Blurriness');
      expect(setParamCode).toContain('25');
    });

    it('should generate exportFrame and renderQueue scripts', () => {
      const frameCode = ExtendScriptTemplates.exportFrame({
        compIdentifier: 'Comp 1',
        time: 1.0,
        outputPath: 'C:/preview.png'
      });
      expect(frameCode).toContain('saveFrameToPng(time, outFile)');

      const rqCode = ExtendScriptTemplates.renderQueueAdd({
        compIdentifier: 'Comp 1',
        outputPath: 'C:/render.mp4',
        outputModuleTemplate: 'High Quality'
      });
      expect(rqCode).toContain('renderQueue.items.add');
      expect(rqCode).toContain('High Quality');
    });
  });

  describe('bugs found against real After Effects', () => {
    it('sets opacity and rotation to 0 instead of skipping them', () => {
      const code = ExtendScriptTemplates.modifyLayer({
        compIdentifier: 'C',
        layerIdentifier: 'L',
        transform: { opacity: 0, rotation: 0 }
      });
      expect(code).toContain('setOrKey(t.property("Opacity"), 0)');
      expect(code).toContain('setOrKey(t.property("Rotation"), 0)');
    });

    it('keys the current time when a property is already keyframed', () => {
      const code = ExtendScriptTemplates.setPropertyValue({
        compIdentifier: 'C',
        layerIdentifier: 'L',
        propertyPath: ['Transform', 'Scale'],
        value: [50, 50]
      });
      expect(code).toContain('currentProp.numKeys > 0');
      expect(code).toContain('setValueAtTime(comp.time');
    });

    it('wraps scripts with a cancel check that runs before anything else', () => {
      const wrapped = wrapExtendScript('app.project.items.addComp("x",1,1,1,1,1);', {
        cancelPath: 'C:/t/ae_cancel_1',
        scriptPath: 'C:/t/ae_exec_1.jsx'
      });
      const cancelAt = wrapped.indexOf('"C:/t/ae_cancel_1"');
      expect(cancelAt).toBeGreaterThan(-1);
      expect(cancelAt).toBeLessThan(wrapped.indexOf('beginUndoGroup'));
      expect(wrapped).toContain('"C:/t/ae_exec_1.jsx"');
    });

    it('maps FULL justification and reports the render queue index', () => {
      const text = ExtendScriptTemplates.createTextLayer({ compIdentifier: 'C', text: 'x', justification: 'FULL' });
      expect(text).toContain('FULL_JUSTIFY_LASTLINE_LEFT');
      const rq = ExtendScriptTemplates.renderQueueAdd({ compIdentifier: 'C', outputPath: 'C:/o.mov' });
      expect(rq).toContain('renderQueue.numItems');
    });
  });
});

describe('generated scripts run against a fake project', () => {
  class CompItem {
    name = 'C';
    time = 2;
    constructor(public layers: any = {}, private found: any = null) {}
    layer() {
      return this.found;
    }
  }
  const run = (code: string, comp: CompItem, renderQueue: any = {}) => {
    const app = { project: { numItems: 1, item: () => comp, renderQueue } };
    class File {
      constructor(public fsName: string) {}
    }
    return new Function('app', 'CompItem', 'File', 'ParagraphJustification', code)(app, CompItem, File, {});
  };

  it('sets a keyframed effect parameter at the current time', () => {
    const calls: any[] = [];
    const param = {
      name: 'Blurriness',
      numKeys: 2,
      value: 0,
      setValue: () => {
        throw new Error('property has keyframes');
      },
      setValueAtTime: (time: number, value: number) => calls.push([time, value]),
      valueAtTime: () => 25
    };
    const effect = { name: 'Blur', property: () => param };
    const comp = new CompItem({}, { property: () => ({ property: () => effect }) });
    const code = ExtendScriptTemplates.setEffectParameter({ compIdentifier: 'C', layerIdentifier: 1, effectIdentifier: 'Blur', parameterName: 'Blurriness', value: 25 });
    expect(run(code, comp)).toMatchObject({ value: 25, keyframedAtTime: 2 });
    expect(calls).toEqual([[2, 25]]);
  });

  it('reports a render template that does not exist and removes the queued item', () => {
    let queued = 0;
    const applyTemplate = (name: string) => {
      if (name !== 'Lossless') throw new Error('no such template');
    };
    const items = { add: () => (queued++, { applyTemplate, outputModule: () => ({ applyTemplate }), remove: () => queued-- }) };
    const add = (outputModuleTemplate: string) =>
      run(ExtendScriptTemplates.renderQueueAdd({ compIdentifier: 'C', outputPath: 'C:/o.mov', outputModuleTemplate }), new CompItem(), { items, numItems: 1 });
    expect(() => add('Losless')).toThrow('Output module template could not be applied: Losless');
    expect(queued).toBe(0);
    expect(add('Lossless').status).toBe('QUEUED');
    expect(queued).toBe(1);
  });

  it('gives a text stroke a visible default width', () => {
    const code = ExtendScriptTemplates.createTextLayer({ compIdentifier: 'C', text: 'x', strokeColor: [1, 0, 0] });
    const doc: any = {};
    const prop = { value: doc, setValue: () => {} };
    run(code, new CompItem({ addText: () => ({ property: () => ({ ...prop, property: () => prop }) }) }));
    expect(doc.strokeWidth).toBe(2);
  });
});
