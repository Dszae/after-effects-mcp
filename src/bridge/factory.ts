import { IAEBridge } from './bridge-interface.js';
import { CLIBridge } from './cli-bridge.js';
import { SocketBridge } from './socket-bridge.js';
import { MockAEBridge } from './mock-bridge.js';
import { AEDetector } from './detector.js';
import { BridgeOptions } from '../types/index.js';

export class BridgeFactory {
  public static async createBridge(options: BridgeOptions = {}): Promise<IAEBridge> {
    const prefer = options.preferMode || (process.env['AE_MCP_BRIDGE_MODE'] as any) || 'auto';

    if (prefer === 'mock') {
      return new MockAEBridge();
    }

    if (prefer === 'socket') {
      const socketBridge = new SocketBridge(options.socketPort || 12492);
      await socketBridge.startServer().catch(() => {});
      return socketBridge;
    }

    if (prefer === 'cli') {
      return new CLIBridge({
        appPath: options.afterEffectsPath,
        aerenderPath: options.aerenderPath,
        tempDir: options.tempDir
      });
    }

    // Auto mode
    const installed = AEDetector.getInstalledVersions();
    if (installed.length > 0) {
      return new CLIBridge({
        appPath: options.afterEffectsPath || installed[0].appPath,
        aerenderPath: options.aerenderPath || installed[0].aerenderPath,
        tempDir: options.tempDir
      });
    }

    // Fallback to Mock if AE is not installed on this machine
    return new MockAEBridge();
  }
}
