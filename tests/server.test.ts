import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

describe('Tool schemas and errors over MCP', () => {
  it('advertises string-or-number identifiers and no $schema marker', async () => {
    const server = new AfterEffectsMcpServer();
    server.setBridge(new MockAEBridge());
    const tools = server.getRegistry().getToolsList();
    const getComp = tools.find(t => t.name === 'ae_get_composition')!;
    expect(getComp.inputSchema.type).toBe('object');
    expect(getComp.inputSchema.$schema).toBeUndefined();
    expect(getComp.inputSchema.properties.compIdentifier.type).toEqual(['string', 'number']);
    expect(getComp.inputSchema.required).toEqual(['compIdentifier']);
  });

  it('returns readable validation errors', async () => {
    const server = new AfterEffectsMcpServer();
    server.setBridge(new MockAEBridge());
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 't', version: '1.0.0' }, { capabilities: {} });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const res: any = await client.callTool({ name: 'ae_create_solid_layer', arguments: { compIdentifier: 'C', name: 'BG', color: [2, 0, 0] } });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Invalid arguments for ae_create_solid_layer');
    expect(res.content[0].text).toContain('color');
    await client.close();
  });

  it('sends exported frames as MCP image content', async () => {
    const server = new AfterEffectsMcpServer();
    const fakeCli: any = { mode: 'cli', executeScript: async () => ({ success: true, data: {}, bridge: 'cli' }) };
    server.setBridge(fakeCli);
    vi.spyOn(server.getRegistry(), 'executeTool').mockResolvedValue({ outputPath: 'f.png', imageBase64: 'QUJD' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 't', version: '1.0.0' }, { capabilities: {} });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const res: any = await client.callTool({ name: 'ae_export_frame', arguments: { compIdentifier: 'C', outputPath: 'f.png' } });
    expect(res.content[0]).toEqual({ type: 'image', data: 'QUJD', mimeType: 'image/png' });
    expect(res.content[1].text).not.toContain('QUJD');
    await client.close();
    vi.restoreAllMocks();
  });

  it('streams render progress as MCP progress notifications', async () => {
    const server = new AfterEffectsMcpServer();
    server.setBridge(new MockAEBridge());
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 't', version: '1.0.0' }, { capabilities: {} });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const updates: any[] = [];
    await client.callTool(
      { name: 'ae_render_composition', arguments: { compName: 'C', outputPath: 'o.mov', startFrame: 0, endFrame: 10 } },
      undefined,
      { onprogress: p => updates.push(p) }
    );
    expect(updates.length).toBeGreaterThan(0);
    expect(updates[updates.length - 1].total).toBe(10);
    await client.close();
  });
});
