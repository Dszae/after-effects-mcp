import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AfterEffectsMcpServer } from '../src/server.js';
import { MockAEBridge } from '../src/bridge/mock-bridge.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

describe('AfterEffectsMcpServer Full MCP Protocol E2E', () => {
  let server: AfterEffectsMcpServer;
  let mockBridge: MockAEBridge;
  let client: Client;

  beforeEach(async () => {
    server = new AfterEffectsMcpServer();
    mockBridge = new MockAEBridge();
    server.setBridge(mockBridge);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    client = new Client({ name: 'test-mcp-client', version: '1.0.0' }, { capabilities: {} });

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport)
    ]);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  it('client should list all tools through MCP protocol', async () => {
    const res = await client.listTools();
    expect(res.tools.length).toBeGreaterThanOrEqual(30);
    const compTool = res.tools.find(t => t.name === 'ae_create_composition');
    expect(compTool).toBeDefined();
    expect(compTool?.description).toContain('composition');
  });

  it('client should call tool successfully through MCP protocol', async () => {
    const res = await client.callTool({
      name: 'ae_get_system_status',
      arguments: {}
    });

    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(1);
    const text = (res.content[0] as any).text;
    const parsed = JSON.parse(text);
    expect(parsed.isAvailable).toBe(true);
    expect(parsed.bridgeMode).toBe('mock');
  });

  it('client should receive structured error on invalid tool execution', async () => {
    const res = await client.callTool({
      name: 'ae_create_composition',
      arguments: {
        name: 'Invalid Comp',
        width: -500 // schema validation failure
      }
    });

    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('Error executing ae_create_composition');
  });

  it('should auto-initialize if not pre-initialized', async () => {
    const freshServer = new AfterEffectsMcpServer();
    const [cTransport, sTransport] = InMemoryTransport.createLinkedPair();
    const freshClient = new Client({ name: 'fresh-client', version: '1.0.0' });

    await Promise.all([
      freshServer.connect(sTransport),
      freshClient.connect(cTransport)
    ]);

    const list = await freshClient.listTools();
    expect(list.tools.length).toBeGreaterThan(0);

    const callRes = await freshClient.callTool({
      name: 'ae_get_system_status',
      arguments: {}
    });
    expect(callRes.isError).toBeFalsy();

    await freshClient.close();
    await freshServer.close();
  });

  it('should call bridge close if bridge implements close', async () => {
    const bridgeWithClose: any = new MockAEBridge();
    bridgeWithClose.close = async () => {};
    const s = new AfterEffectsMcpServer();
    s.setBridge(bridgeWithClose);
    await s.close();
  });
});
