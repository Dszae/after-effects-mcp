export * from './ae-state.js';

export interface ScriptExecutionResult<T = any> {
  success: boolean;
  data?: T;
  error?: {
    message: string;
    line?: number;
    fileName?: string;
    stack?: string;
  };
  executionTimeMs?: number;
  bridge: 'cli' | 'mock';
}

export interface RenderProgressUpdate {
  frame: number;
  totalFrames: number;
  percentage: number;
  elapsedSeconds: number;
  status: 'rendering' | 'finished' | 'error';
  logLine: string;
}

export interface BridgeOptions {
  timeoutMs?: number;
  afterEffectsPath?: string;
  aerenderPath?: string;
  tempDir?: string;
  preferMode?: 'auto' | 'cli' | 'mock';
}
