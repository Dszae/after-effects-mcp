#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AfterEffectsMcpServer } from './server.js';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const server = new AfterEffectsMcpServer();

  const preferMode = (process.env['AE_MCP_BRIDGE_MODE'] as any) || 'auto';
  await server.initialize({ preferMode });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(`[After Effects MCP] Server running on stdio (Bridge mode: ${preferMode})\n`);

  process.on('SIGINT', async () => {
    await server.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    await server.close();
    process.exit(0);
  });
}

main().catch((err) => {
  process.stderr.write(`[After Effects MCP] Fatal error: ${err?.message || err}\n`);
  process.exit(1);
});
