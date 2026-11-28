import { spawn } from 'node:child_process';
import { IAEBridge } from '../../bridge/bridge-interface.js';
import { AEDetector } from '../../bridge/detector.js';
import { withoutAgentSessionEnv } from '../../bridge/session-env.js';

export async function handleSystemStatus(bridge: IAEBridge) {
  return await bridge.getStatus();
}

export async function handleLaunchApp(params: { versionYear?: number }) {
  const versions = AEDetector.getInstalledVersions();
  if (versions.length === 0) {
    throw new Error('No Adobe After Effects installation found on this system');
  }

  let target = versions[0];
  if (params.versionYear) {
    const match = versions.find(v => v.year === params.versionYear);
    if (!match) {
      throw new Error(`After Effects ${params.versionYear} is not installed. Installed: ${versions.map(v => v.versionName).join(', ')}`);
    }
    target = match;
  }

  const running = AEDetector.isAppRunning();
  if (running.isRunning) {
    return {
      success: true,
      alreadyRunning: true,
      message: `${target.versionName} is already running (PID: ${running.pid})`,
      appPath: target.appPath
    };
  }

  const child =
    process.platform === 'darwin'
      ? spawn('open', ['-a', target.appPath], { detached: true, stdio: 'ignore' })
      : spawn(target.appPath, [], { detached: true, stdio: 'ignore', env: withoutAgentSessionEnv(process.env) });
  child.on('error', () => undefined); // a failed launch must not crash the server
  child.unref();

  return {
    success: true,
    launched: true,
    version: target.versionName,
    appPath: target.appPath,
    message: `Launched ${target.versionName}`
  };
}

export async function handleEvalScript(bridge: IAEBridge, params: { script: string; undoName?: string }) {
  const res = await bridge.executeScript(params.script, { undoName: params.undoName });
  if (!res.success) {
    throw new Error(res.error?.message || 'Script execution failed');
  }
  return res.data;
}
