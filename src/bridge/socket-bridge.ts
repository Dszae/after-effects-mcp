import net from 'node:net';
import { IAEBridge, ExecuteOptions, RenderOptions } from './bridge-interface.js';
import { AEDetector } from './detector.js';
import { ScriptExecutionResult, AESystemStatus } from '../types/index.js';

export class SocketBridge implements IAEBridge {
  public readonly mode = 'socket';
  private port: number;
  private server: net.Server | null = null;
  private clientSocket: net.Socket | null = null;
  private pendingResolvers: Map<string, { resolve: (res: any) => void; reject: (err: any) => void }> = new Map();
  private isListening = false;

  constructor(port: number = 12492) {
    this.port = port;
  }

  public async startServer(): Promise<void> {
    if (this.isListening) return;

    return new Promise((resolve, reject) => {
      this.server = net.createServer(socket => {
        this.clientSocket = socket;

        let buffer = '';
        socket.on('data', chunk => {
          buffer += chunk.toString('utf8');
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.trim()) {
              try {
                const response = JSON.parse(line.trim());
                // Handle the first pending request
                const firstKey = this.pendingResolvers.keys().next().value;
                if (firstKey) {
                  const resolver = this.pendingResolvers.get(firstKey);
                  this.pendingResolvers.delete(firstKey);
                  resolver?.resolve(response);
                }
              } catch (e) {
                // parse error
              }
            }
          }
        });

        socket.on('close', () => {
          this.clientSocket = null;
        });

        socket.on('error', () => {
          this.clientSocket = null;
        });
      });

      this.server.on('error', reject);

      this.server.listen(this.port, '127.0.0.1', () => {
        this.isListening = true;
        resolve();
      });
    });
  }

  public async isReady(): Promise<boolean> {
    return this.clientSocket !== null && !this.clientSocket.destroyed;
  }

  public async getStatus(): Promise<AESystemStatus> {
    const full = await AEDetector.getFullStatus('socket');
    return {
      ...full,
      isRunning: this.clientSocket !== null || full.isRunning
    };
  }

  public async executeScript<T = any>(code: string, options: ExecuteOptions = {}): Promise<ScriptExecutionResult<T>> {
    if (!this.clientSocket || this.clientSocket.destroyed) {
      return {
        success: false,
        error: { message: 'After Effects socket client is not connected. Launch AE with socket-listener.jsx or use CLI mode.' },
        bridge: 'socket'
      };
    }

    const reqId = Math.random().toString(36).substring(7);
    const timeoutMs = options.timeoutMs || 30000;
    const startTime = Date.now();

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingResolvers.delete(reqId);
        resolve({
          success: false,
          error: { message: `Socket command timed out after ${timeoutMs}ms` },
          bridge: 'socket'
        });
      }, timeoutMs);

      this.pendingResolvers.set(reqId, {
        resolve: (resp: any) => {
          clearTimeout(timer);
          resolve({
            success: resp.success,
            data: resp.data,
            error: resp.error,
            executionTimeMs: Date.now() - startTime,
            bridge: 'socket'
          });
        },
        reject: (err: any) => {
          clearTimeout(timer);
          resolve({
            success: false,
            error: { message: err?.message || String(err) },
            executionTimeMs: Date.now() - startTime,
            bridge: 'socket'
          });
        }
      });

      // Send single line to socket
      const payload = code.replace(/[\r\n]+/g, ' ') + '\n';
      this.clientSocket?.write(payload);
    });
  }

  public async render(_options: RenderOptions): Promise<{ success: boolean; outputPath: string; totalFramesRendered?: number; logs: string[] }> {
    throw new Error('Direct render via socket is not supported. Use aerender or CLI bridge.');
  }

  public async close(): Promise<void> {
    if (this.clientSocket) {
      this.clientSocket.destroy();
      this.clientSocket = null;
    }
    if (this.server) {
      this.server.close();
      this.server = null;
      this.isListening = false;
    }
  }
}
