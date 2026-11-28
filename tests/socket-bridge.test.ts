import { describe, it, expect, afterEach } from 'vitest';
import net from 'node:net';
import { SocketBridge } from '../src/bridge/socket-bridge.js';
import { BridgeFactory } from '../src/bridge/factory.js';

describe('SocketBridge & BridgeFactory', () => {
  let bridge: SocketBridge | null = null;

  afterEach(async () => {
    if (bridge) {
      await bridge.close();
      bridge = null;
    }
  });

  it('should initialize and report not ready when no AE client is connected', async () => {
    bridge = new SocketBridge(12499);
    await bridge.startServer();
    const ready = await bridge.isReady();
    expect(ready).toBe(false);

    const execRes = await bridge.executeScript('return 42;');
    expect(execRes.success).toBe(false);
    expect(execRes.error?.message).toContain('socket client is not connected');
  });

  it('should receive script execution from connected socket client', async () => {
    bridge = new SocketBridge(12496);
    await bridge.startServer();

    // Connect a mock ExtendScript client
    const client = net.connect(12496, '127.0.0.1', () => {
      // client connected
    });

    client.on('data', () => {
      // Respond to the command
      client.write(JSON.stringify({ success: true, data: { status: 'from-socket' } }) + '\n');
    });

    // Wait 50ms for socket registration
    await new Promise(r => setTimeout(r, 50));
    expect(await bridge.isReady()).toBe(true);

    const execRes = await bridge.executeScript('return 100;');
    expect(execRes.success).toBe(true);
    expect(execRes.data).toEqual({ status: 'from-socket' });

    client.destroy();
  });

  it('should throw when render is attempted over socket bridge', async () => {
    bridge = new SocketBridge(12498);
    await expect(
      bridge.render({
        compName: 'Comp 1',
        outputPath: 'C:/out.mov'
      })
    ).rejects.toThrow('Direct render via socket is not supported');
  });

  describe('BridgeFactory', () => {
    it('should create mock bridge when preferMode is mock', async () => {
      const b = await BridgeFactory.createBridge({ preferMode: 'mock' });
      expect(b.mode).toBe('mock');
    });

    it('should create cli bridge when preferMode is cli', async () => {
      const b = await BridgeFactory.createBridge({ preferMode: 'cli' });
      expect(b.mode).toBe('cli');
    });

    it('should create socket bridge when preferMode is socket', async () => {
      const b = await BridgeFactory.createBridge({ preferMode: 'socket', socketPort: 12497 });
      expect(b.mode).toBe('socket');
      await b.close?.();
    });
  });
});
