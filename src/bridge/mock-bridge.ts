import { IAEBridge, ExecuteOptions, RenderOptions } from './bridge-interface.js';
import { ScriptExecutionResult, AESystemStatus, AEComposition, AELayer, AERenderQueueItem } from '../types/index.js';

export class MockAEBridge implements IAEBridge {
  public readonly mode = 'mock';

  private projectState = {
    isOpen: true,
    filePath: null as string | null,
    fileName: 'Untitled Project.aep',
    dirty: false,
    bitsPerChannel: 8 as 8 | 16 | 32,
    timeDisplayType: 'TIMECODE' as 'TIMECODE' | 'FRAMES',
    compositions: [] as AEComposition[],
    renderQueue: [] as AERenderQueueItem[],
    nextId: 1
  };

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.projectState = {
      isOpen: true,
      filePath: null,
      fileName: 'Untitled Project.aep',
      dirty: false,
      bitsPerChannel: 8,
      timeDisplayType: 'TIMECODE',
      compositions: [],
      renderQueue: [],
      nextId: 1
    };
  }

  public async isReady(): Promise<boolean> {
    return true;
  }

  public async getStatus(): Promise<AESystemStatus> {
    return {
      isAvailable: true,
      installedVersions: [
        {
          versionName: 'Adobe After Effects 2025 (Simulated)',
          year: 2025,
          appPath: 'C:\\Program Files\\Adobe\\Adobe After Effects 2025\\Support Files\\AfterFX.exe',
          aerenderPath: 'C:\\Program Files\\Adobe\\Adobe After Effects 2025\\Support Files\\aerender.exe'
        }
      ],
      activeVersion: 'Adobe After Effects 2025 (Simulated)',
      isRunning: true,
      processId: 1234,
      bridgeMode: 'mock',
      platform: 'win32',
      project: {
        isOpen: this.projectState.isOpen,
        filePath: this.projectState.filePath,
        fileName: this.projectState.fileName,
        dirty: this.projectState.dirty,
        bitsPerChannel: this.projectState.bitsPerChannel,
        timeDisplayType: this.projectState.timeDisplayType,
        totalItems: this.projectState.compositions.length,
        compositionsCount: this.projectState.compositions.length,
        footageCount: 0,
        folderCount: 0
      }
    };
  }

  public async executeScript<T = any>(code: string, _options?: ExecuteOptions): Promise<ScriptExecutionResult<T>> {
    try {
      // 1. Create Composition
      if (code.includes('items.addComp(')) {
        const nameMatch = code.match(/addComp\s*\(\s*([\s\S]*?),/);
        let name = 'Comp 1';
        if (nameMatch) {
          try {
            name = JSON.parse(nameMatch[1].trim());
          } catch {
            name = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
          }
        }

        const newComp: AEComposition = {
          id: this.projectState.nextId++,
          name,
          width: 1920,
          height: 1080,
          pixelAspect: 1.0,
          frameRate: 30,
          duration: 10,
          workAreaStart: 0,
          workAreaDuration: 10,
          bgColor: [0, 0, 0],
          layers: []
        };
        this.projectState.compositions = [...this.projectState.compositions, newComp];
        this.projectState.dirty = true;
        return {
          success: true,
          data: {
            id: newComp.id,
            name: newComp.name,
            width: newComp.width,
            height: newComp.height,
            frameRate: newComp.frameRate,
            duration: newComp.duration
          } as any,
          bridge: 'mock'
        };
      }

      // 2. Duplicate Composition
      if (code.includes('.duplicate()')) {
        const comp = this.getOrCreateFirstComp();
        const dupComp: AEComposition = {
          ...comp,
          id: this.projectState.nextId++,
          name: `${comp.name} Copy`
        };
        this.projectState.compositions = [...this.projectState.compositions, dupComp];
        return {
          success: true,
          data: {
            id: dupComp.id,
            name: dupComp.name,
            width: dupComp.width,
            height: dupComp.height,
            frameRate: dupComp.frameRate,
            duration: dupComp.duration
          } as any,
          bridge: 'mock'
        };
      }

      // 3. List Compositions
      if (code.includes('comps.push(')) {
        const result = this.projectState.compositions.map(c => ({
          id: c.id,
          name: c.name,
          width: c.width,
          height: c.height,
          pixelAspect: c.pixelAspect,
          frameRate: c.frameRate,
          duration: c.duration,
          workAreaStart: c.workAreaStart,
          workAreaDuration: c.workAreaDuration,
          bgColor: c.bgColor,
          layersCount: c.layers.length
        }));
        return { success: true, data: result as any, bridge: 'mock' };
      }

      // 4. Add Text Layer
      if (code.includes('layers.addText(')) {
        const textMatch = code.match(/addText\s*\(\s*([\s\S]*?)\)/);
        let text = 'Sample Text';
        if (textMatch) {
          try {
            text = JSON.parse(textMatch[1].trim());
          } catch {
            text = textMatch[1].trim().replace(/^['"]|['"]$/g, '');
          }
        }
        const comp = this.getOrCreateFirstComp();
        const layer: AELayer = {
          index: comp.layers.length + 1,
          name: text,
          type: 'Text',
          enabled: true,
          locked: false,
          solo: false,
          shy: false,
          is3D: false,
          hasAudio: false,
          inPoint: 0,
          outPoint: comp.duration,
          startTime: 0,
          stretch: 100,
          blendingMode: 'NORMAL',
          transform: {
            position: [comp.width / 2, comp.height / 2],
            scale: [100, 100],
            opacity: 100,
            rotation: 0
          },
          textData: {
            text,
            fontSize: 48,
            fontFamily: 'Arial',
            justification: 'LEFT'
          }
        };
        comp.layers = [...comp.layers, layer];
        return {
          success: true,
          data: {
            index: layer.index,
            name: layer.name,
            type: 'Text',
            text,
            position: layer.transform.position
          } as any,
          bridge: 'mock'
        };
      }

      // 5. Add Solid Layer
      if (code.includes('layers.addSolid(') && !code.includes('adjustmentLayer = true')) {
        const comp = this.getOrCreateFirstComp();
        const layer: AELayer = {
          index: comp.layers.length + 1,
          name: 'Solid 1',
          type: 'Solid',
          enabled: true,
          locked: false,
          solo: false,
          shy: false,
          is3D: false,
          hasAudio: false,
          inPoint: 0,
          outPoint: comp.duration,
          startTime: 0,
          stretch: 100,
          blendingMode: 'NORMAL',
          transform: {
            position: [comp.width / 2, comp.height / 2],
            scale: [100, 100],
            opacity: 100,
            rotation: 0
          },
          solidData: {
            color: [0, 0, 0],
            width: comp.width,
            height: comp.height
          }
        };
        comp.layers = [...comp.layers, layer];
        return {
          success: true,
          data: {
            index: layer.index,
            name: layer.name,
            type: 'Solid',
            width: comp.width,
            height: comp.height,
            color: [0, 0, 0]
          } as any,
          bridge: 'mock'
        };
      }

      // 6. Add Shape Layer
      if (code.includes('layers.addShape(')) {
        const comp = this.getOrCreateFirstComp();
        const layer: AELayer = {
          index: comp.layers.length + 1,
          name: 'Shape Layer 1',
          type: 'Shape',
          enabled: true,
          locked: false,
          solo: false,
          shy: false,
          is3D: false,
          hasAudio: false,
          inPoint: 0,
          outPoint: comp.duration,
          startTime: 0,
          stretch: 100,
          blendingMode: 'NORMAL',
          transform: {
            position: [comp.width / 2, comp.height / 2],
            scale: [100, 100],
            opacity: 100,
            rotation: 0
          }
        };
        comp.layers = [...comp.layers, layer];
        return {
          success: true,
          data: {
            index: layer.index,
            name: layer.name,
            type: 'Shape',
            shapeType: 'rectangle',
            size: [100, 100]
          } as any,
          bridge: 'mock'
        };
      }

      // 7. Add Null Layer
      if (code.includes('layers.addNull(')) {
        const comp = this.getOrCreateFirstComp();
        const layer: AELayer = {
          index: comp.layers.length + 1,
          name: 'Null Controller',
          type: 'Null',
          enabled: true,
          locked: false,
          solo: false,
          shy: false,
          is3D: false,
          hasAudio: false,
          inPoint: 0,
          outPoint: comp.duration,
          startTime: 0,
          stretch: 100,
          blendingMode: 'NORMAL',
          transform: {
            position: [comp.width / 2, comp.height / 2],
            scale: [100, 100],
            opacity: 100,
            rotation: 0
          }
        };
        comp.layers = [...comp.layers, layer];
        return {
          success: true,
          data: {
            index: layer.index,
            name: layer.name,
            type: 'Null'
          } as any,
          bridge: 'mock'
        };
      }

      // 8. Add Effect
      if (code.includes('effectsGroup.addProperty(')) {
        const match = code.match(/addProperty\s*\(\s*([\s\S]*?)\)/);
        let effectName = 'Gaussian Blur';
        if (match) {
          try {
            effectName = JSON.parse(match[1].trim());
          } catch {
            effectName = match[1].trim().replace(/^['"]|['"]$/g, '');
          }
        }
        return {
          success: true,
          data: {
            success: true,
            effectIndex: 1,
            effectName,
            matchName: 'ADBE ' + effectName.replace(/\s+/g, '')
          } as any,
          bridge: 'mock'
        };
      }

      // 9. Export Frame
      if (code.includes('saveFrameToPng(')) {
        return {
          success: true,
          data: {
            success: true,
            outputPath: 'mock_frame.png',
            time: 0,
            width: 1920,
            height: 1080
          } as any,
          bridge: 'mock'
        };
      }

      // 10. Render Queue Add
      if (code.includes('renderQueue.items.add(')) {
        const item: AERenderQueueItem = {
          index: this.projectState.renderQueue.length + 1,
          compName: 'Comp 1',
          status: 'QUEUED',
          outputPath: 'output.mov'
        };
        this.projectState.renderQueue.push(item);
        return {
          success: true,
          data: {
            success: true,
            queueIndex: item.index,
            compName: item.compName,
            outputPath: item.outputPath,
            status: item.status
          } as any,
          bridge: 'mock'
        };
      }

      // 11. Project Operations
      if (code.includes('app.open(')) {
        const fileMatch = code.match(/new File\(([\s\S]*?)\)/);
        const targetPath = fileMatch ? JSON.parse(fileMatch[1]) : 'C:\\Projects\\test.aep';
        this.projectState.filePath = targetPath;
        this.projectState.fileName = targetPath.split(/[\\/]/).pop() || 'test.aep';
        this.projectState.dirty = false;
        return {
          success: true,
          data: { success: true, filePath: targetPath, fileName: this.projectState.fileName } as any,
          bridge: 'mock'
        };
      }

      if (code.includes('app.project.save(') || code.includes('app.project.save()')) {
        const fileMatch = code.match(/new File\(([\s\S]*?)\)/);
        if (fileMatch) {
          this.projectState.filePath = JSON.parse(fileMatch[1]);
        }
        this.projectState.dirty = false;
        return {
          success: true,
          data: { success: true, filePath: this.projectState.filePath || 'saved.aep' } as any,
          bridge: 'mock'
        };
      }

      if (code.includes('app.project.close(')) {
        this.projectState.isOpen = false;
        return { success: true, data: { success: true, message: 'Project closed' } as any, bridge: 'mock' };
      }

      if (code.includes('app.newProject()')) {
        this.reset();
        return { success: true, data: { success: true, message: 'New project created' } as any, bridge: 'mock' };
      }

      // Default generic return
      return {
        success: true,
        data: { executed: true } as any,
        bridge: 'mock'
      };
    } catch (err: any) {
      return {
        success: false,
        error: { message: err?.message || String(err) },
        bridge: 'mock'
      };
    }
  }

  public async render(options: RenderOptions): Promise<{ success: boolean; outputPath: string; totalFramesRendered?: number; logs: string[] }> {
    const totalFrames = (options.endFrame || 300) - (options.startFrame || 0);
    const logs: string[] = [];

    for (let f = 0; f <= totalFrames; f += Math.max(1, Math.floor(totalFrames / 5))) {
      const progress = {
        frame: f,
        totalFrames,
        percentage: Math.round((f / totalFrames) * 100),
        elapsedSeconds: f * 0.05,
        status: f === totalFrames ? ('finished' as const) : ('rendering' as const),
        logLine: `PROGRESS: Frame ${f} of ${totalFrames}`
      };
      logs.push(progress.logLine);
      options.onProgress?.(progress);
    }

    return {
      success: true,
      outputPath: options.outputPath,
      totalFramesRendered: totalFrames,
      logs
    };
  }

  private getOrCreateFirstComp(): AEComposition {
    if (this.projectState.compositions.length === 0) {
      const comp: AEComposition = {
        id: this.projectState.nextId++,
        name: 'Comp 1',
        width: 1920,
        height: 1080,
        pixelAspect: 1.0,
        frameRate: 30,
        duration: 10,
        workAreaStart: 0,
        workAreaDuration: 10,
        bgColor: [0, 0, 0],
        layers: []
      };
      this.projectState.compositions.push(comp);
      return comp;
    }
    return this.projectState.compositions[0];
  }
}
