#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AfterEffectsMcpServer } from './server.js';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const MODES = ['auto', 'cli', 'mock'] as const;

async function main() {
  const server = new AfterEffectsMcpServer();

  const requested = process.env['AE_MCP_BRIDGE_MODE'] || 'auto';
  const preferMode = (MODES as readonly string[]).includes(requested) ? (requested as (typeof MODES)[number]) : 'auto';
  if (preferMode !== requested) {
    process.stderr.write(`[After Effects MCP] Unknown AE_MCP_BRIDGE_MODE "${requested}", using "auto". Valid: ${MODES.join(', ')}\n`);
  }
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
