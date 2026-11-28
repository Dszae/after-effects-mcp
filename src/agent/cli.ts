#!/usr/bin/env node
import dotenv from 'dotenv';
import { BridgeFactory } from '../bridge/factory.js';
import { ToolRegistry } from '../tools/registry.js';
import { AEAgentRunner } from './runner.js';

dotenv.config();

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    console.log(`
╔════════════════════════════════════════════════════════════════════╗
║                   After Effects AI Agent CLI                       ║
╚════════════════════════════════════════════════════════════════════╝

Usage:
  ae-agent "<prompt>" [options]

Options:
  --provider <openai|anthropic|gemini>   LLM provider (defaults to auto-detection from env)
  --model <model_name>                  Target model (e.g. gpt-4o, claude-sonnet-5-5, gemini-2.5-pro)
  --mode <auto|cli|mock>                Bridge mode (defaults to auto; mock simulates AE for testing)
  --help, -h                            Show this help menu

Environment Variables:
  OPENAI_API_KEY      OpenAI API key
  ANTHROPIC_API_KEY   Anthropic API key
  GEMINI_API_KEY      Google Gemini API key
  AE_MCP_BRIDGE_MODE  Force bridge mode ("auto", "cli", "mock")
  AE_APP_PATH         Path to AfterFX.exe / After Effects .app if not auto-detected
  AE_AERENDER_PATH    Path to aerender if not auto-detected

Examples:
  ae-agent "Create a 1920x1080 30fps comp called Intro and add a centered white text layer 'Hello World'"
  ae-agent "Add a camera layer and a spotlight pointing to the center" --model gpt-4o
`);
    process.exit(0);
  }

  const prompt = args[0];
  let provider: 'openai' | 'anthropic' | 'gemini' | undefined;
  let model: string | undefined;
  let mode: 'cli' | 'mock' | 'auto' = 'auto';

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--provider' && args[i + 1]) provider = args[++i] as any;
    else if (args[i] === '--model' && args[i + 1]) model = args[++i];
    else if (args[i] === '--mode' && args[i + 1]) mode = args[++i] as any;
    else {
      console.error(`Unknown option: ${args[i]} (see --help)`);
      process.exit(1);
    }
  }
  if (provider && !['openai', 'anthropic', 'gemini'].includes(provider)) {
    console.error(`Unknown provider "${provider}". Use openai, anthropic or gemini.`);
    process.exit(1);
  }
  if (!['auto', 'cli', 'mock'].includes(mode)) {
    console.error(`Unknown mode "${mode}". Use auto, cli or mock.`);
    process.exit(1);
  }

  console.log(`\n🎬 Initializing After Effects AI Agent...`);
  const bridge = await BridgeFactory.createBridge({ preferMode: mode });
  const registry = new ToolRegistry(bridge);
  const runner = new AEAgentRunner(registry);

  console.log(`🎯 Prompt: "${prompt}"`);
  console.log(`⚡ Execution Bridge: ${bridge.mode.toUpperCase()}\n`);

  try {
    const { finalResponse } = await runner.run(prompt, {
      provider,
      model,
      onStep: (step) => {
        if (step.type === 'tool_call') {
          console.log(`\x1b[36m⚙ Calling Tool:\x1b[0m \x1b[1m${step.content.name}\x1b[0m`);
          console.log(`   Args: ${JSON.stringify(step.content.args)}`);
        } else if (step.type === 'tool_result') {
          console.log(`\x1b[32m✔ Result:\x1b[0m ${JSON.stringify(step.content.result).slice(0, 150)}...\n`);
        }
      }
    });

    console.log(`\n\x1b[1m\x1b[35m🤖 Final Response:\x1b[0m\n${finalResponse}\n`);
  } catch (err: any) {
    console.error(`\x1b[31m✖ Error:\x1b[0m ${err?.message || err}`);
    process.exit(1);
  }
}

main();
