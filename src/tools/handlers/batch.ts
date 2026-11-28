import { IAEBridge } from '../../bridge/bridge-interface.js';

export async function handleBatchCommands(
  bridge: IAEBridge,
  executor: (toolName: string, args: any) => Promise<any>,
  params: {
    undoName: string;
    commands: Array<{ tool: string; args: any }>;
  }
) {
  const results: Array<{ tool: string; success: boolean; result?: any; error?: string }> = [];

  for (const cmd of params.commands) {
    try {
      const res = await executor(cmd.tool, cmd.args);
      results.push({ tool: cmd.tool, success: true, result: res });
    } catch (err: any) {
      results.push({ tool: cmd.tool, success: false, error: err?.message || String(err) });
      break; // Abort further commands in the batch on first failure to maintain integrity
    }
  }

  const allSuccess = results.every(r => r.success);
  return {
    success: allSuccess,
    executedCount: results.length,
    totalCommands: params.commands.length,
    results
  };
}
