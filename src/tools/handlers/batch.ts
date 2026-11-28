import { IAEBridge } from '../../bridge/bridge-interface.js';

export async function handleBatchCommands(
  _bridge: IAEBridge,
  executor: (toolName: string, args: any) => Promise<any>,
  params: {
    commands: Array<{ tool: string; args: any }>;
  }
) {
  const results: Array<{ tool: string; success: boolean; result?: any; error?: string }> = [];

  for (const cmd of params.commands) {
    try {
      if (cmd.tool === 'ae_batch_commands') {
        throw new Error('ae_batch_commands cannot be nested');
      }
      const res = await executor(cmd.tool, cmd.args);
      results.push({ tool: cmd.tool, success: true, result: res });
    } catch (err: any) {
      results.push({ tool: cmd.tool, success: false, error: err?.message || String(err) });
      break; // Later steps usually depend on earlier ones, so stop at the first failure.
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
