import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { IAEBridge } from './bridge/bridge-interface.js';
import { ToolRegistry } from './tools/registry.js';
import { BridgeFactory } from './bridge/factory.js';
import { BridgeOptions } from './types/index.js';

export class AfterEffectsMcpServer {
  private server: Server;
  private bridge: IAEBridge | null = null;
  private registry: ToolRegistry | null = null;

  constructor() {
    this.server = new Server(
      {
        name: 'after-effects-mcp',
        version: '1.0.0'
      },
      {
        capabilities: {
          tools: {}
        }
      }
    );

    this.setupHandlers();
  }

  public async initialize(options: BridgeOptions = {}): Promise<void> {
    this.bridge = await BridgeFactory.createBridge(options);
    this.registry = new ToolRegistry(this.bridge);
  }

  public setBridge(bridge: IAEBridge): void {
    this.bridge = bridge;
    this.registry = new ToolRegistry(bridge);
  }

  public getRegistry(): ToolRegistry {
    if (!this.registry) {
      throw new Error('Server not initialized. Call initialize() first.');
    }
    return this.registry;
  }

  public async connect(transport: Transport): Promise<void> {
    if (!this.bridge) {
      await this.initialize();
    }
    await this.server.connect(transport);
  }

  public async close(): Promise<void> {
    await this.server.close();
    if (this.bridge?.close) {
      await this.bridge.close();
    }
  }

  private setupHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      if (!this.registry) {
        await this.initialize();
      }
      return {
        tools: this.registry!.getToolsList()
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      if (!this.registry) {
        await this.initialize();
      }

      const { name, arguments: args } = request.params;

      try {
        const result = await this.registry!.executeTool(name, args || {});
        return {
          content: [
            {
              type: 'text',
              text: typeof result === 'string' ? result : JSON.stringify(result, null, 2)
            }
          ]
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: 'text',
              text: `Error executing ${name}: ${err?.message || String(err)}`
            }
          ],
          isError: true
        };
      }
    });
  }
}
