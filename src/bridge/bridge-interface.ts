import { ScriptExecutionResult, AESystemStatus, RenderProgressUpdate } from '../types/index.js';

export interface ExecuteOptions {
  undoName?: string;
  timeoutMs?: number;
}

export interface RenderOptions {
  projectPath?: string;
  compName: string;
  outputPath: string;
  startFrame?: number;
  endFrame?: number;
  renderSettingsTemplate?: string;
  outputModuleTemplate?: string;
  onProgress?: (progress: RenderProgressUpdate) => void;
  timeoutMs?: number;
}

export interface IAEBridge {
  readonly mode: 'cli' | 'socket' | 'mock';
  getStatus(): Promise<AESystemStatus>;
  executeScript<T = any>(code: string, options?: ExecuteOptions): Promise<ScriptExecutionResult<T>>;
  render(options: RenderOptions): Promise<{ success: boolean; outputPath: string; totalFramesRendered?: number; logs: string[] }>;
  isReady(): Promise<boolean>;
  close?(): Promise<void>;
}
