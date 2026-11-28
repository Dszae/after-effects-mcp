import { IAEBridge } from './bridge-interface.js';
import { CLIBridge } from './cli-bridge.js';
import { MockAEBridge } from './mock-bridge.js';
import { BridgeOptions } from '../types/index.js';

export class BridgeFactory {
  public static async createBridge(options: BridgeOptions = {}): Promise<IAEBridge> {
    const prefer = options.preferMode || process.env['AE_MCP_BRIDGE_MODE'] || 'auto';

    if (prefer === 'mock') {
      return new MockAEBridge();
    }

    // 'auto' and 'cli' always drive the real app. Never fall back to the mock here:
    // the AI would report edits that never happened. CLIBridge returns a clear error when AE is missing.
    return new CLIBridge({
      appPath: options.afterEffectsPath || process.env['AE_APP_PATH'] || undefined,
      aerenderPath: options.aerenderPath || process.env['AE_AERENDER_PATH'] || undefined,
      tempDir: options.tempDir
    });
  }
}
