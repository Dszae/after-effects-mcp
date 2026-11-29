import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { claudeArgs, codexArgs, runEngine, STOPPED, type EngineRun } from '../src/agent/engines.js';
import { augmentedEnv, findExecutable, resolveLaunch } from '../src/agent/engine-process.js';
import { withoutAgentSessionEnv } from '../src/bridge/session-env.js';
import { runPanelJob } from '../src/agent/panel-job.js';

const SERVER = { command: 'C:/Program Files/nodejs/node.exe', args: ['C:/ae mcp/dist/index.js'], env: { AE_MCP_BRIDGE_MODE: 'auto' } };
const IMAGE = { path: 'C:/jobs/1-2.image.png', mediaType: 'image/png', data: 'iVBO' };

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-engines-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A stand-in CLI: records its argv and stdin, then runs `body` (CommonJS). */
function fakeCli(body: string) {
  const script = path.join(dir, 'fake-cli.cjs');
  fs.writeFileSync(
    script,
    `const fs = require('fs');
const record = ${JSON.stringify(path.join(dir, 'record.json'))};
let input = '';
const save = extra => fs.writeFileSync(record, JSON.stringify({ argv: process.argv.slice(2), input, ...extra }));
const out = obj => process.stdout.write(JSON.stringify(obj) + '\\n');
${body}`
  );
  return { command: process.execPath, prefixArgs: [script] };
}
const recorded = () => JSON.parse(fs.readFileSync(path.join(dir, 'record.json'), 'utf8'));

function runWith(engine: Parameters<typeof runEngine>[0], body: string, extra: Partial<EngineRun> = {}) {
  const steps: any[] = [];
  const promise = runEngine(engine, {
    prompt: 'Add a title "Hi" ✨',
    onStep: s => steps.push(s),
    shouldStop: () => false,
    launch: fakeCli(body),
    cwd: dir,
    env: { ...process.env },
    ...extra
  });
  return { promise, steps };
}

describe('Claude Code engine', () => {
  it('locks Claude Code down to the After Effects tools', () => {
    const args = claudeArgs(SERVER, 'sonnet');
    expect(args).toEqual(expect.arrayContaining(['-p', '--restricted', '--strict-mcp-config', '--no-session-persistence']));
    expect(args[args.indexOf('--input-format') + 1]).toBe('stream-json');
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args[args.indexOf('--allowedTools') + 1]).toBe('mcp__after-effects');
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
    expect(JSON.parse(args[args.indexOf('--mcp-config') + 1])).toEqual({ mcpServers: { 'after-effects': SERVER } });
    expect(args.slice(-2)).toEqual(['--model', 'sonnet']);
  });

  it('streams tool calls, reports failures and returns the answer', async () => {
    const { promise, steps } = runWith(
      'claude-code',
      `process.stdin.on('data', d => input += d).on('end', () => {
        save();
        out({ type: 'system', subtype: 'init' });
        out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__after-effects__ae_create_text_layer', input: { name: 'Title' } }] } });
        out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: 'Comp not found' }] }] } });
        out({ type: 'result', subtype: 'success', is_error: false, result: 'Added the title.' });
      });`
    );
    await expect(promise).resolves.toBe('Added the title.');
    expect(steps).toEqual([
      { type: 'tool_call', content: { name: 'ae_create_text_layer', args: { name: 'Title' } } },
      { type: 'tool_result', content: { name: 'ae_create_text_layer', result: { error: 'Comp not found' } } }
    ]);
    // The prompt goes in on stdin, never on the command line.
    expect(JSON.parse(recorded().input)).toEqual({ type: 'user', message: { role: 'user', content: 'Add a title "Hi" ✨' } });
    expect(recorded().argv).toContain('--restricted');
  });

  it('sends an attached image ahead of the prompt', async () => {
    const { promise } = runWith(
      'claude-code',
      `process.stdin.on('data', d => input += d).on('end', () => { save(); out({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }); });`,
      { image: IMAGE }
    );
    await expect(promise).resolves.toBe('ok');
    expect(recorded().argv.join(' ')).toContain('--input-format stream-json');
    expect(JSON.parse(recorded().input).message.content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBO' } },
      { type: 'text', text: 'Add a title "Hi" ✨' }
    ]);
  });

  it('explains a missing sign-in', async () => {
    const { promise } = runWith('claude-code', `out({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' });`);
    await expect(promise).rejects.toThrow(/Not logged in.*\n.*run `claude`, and sign in/);
  });

  it('reports a crash with its error output', async () => {
    const { promise } = runWith('claude-code', `process.stderr.write('boom\\n'); process.exit(3);`);
    await expect(promise).rejects.toThrow('boom');
  });

  it('stops the CLI when the panel asks', async () => {
    let stop = false;
    const { promise } = runWith('claude-code', `setTimeout(() => {}, 60000); out({ type: 'system' });`, {
      shouldStop: () => stop
    });
    setTimeout(() => (stop = true), 200);
    const started = Date.now();
    await expect(promise).rejects.toThrow(STOPPED);
    expect(Date.now() - started).toBeLessThan(10000);
  });
});

describe('Codex engine', () => {
  it('adds the After Effects server for this run only and pre-approves just its tools', () => {
    const args = codexArgs(SERVER, 'gpt-5');
    expect(args.slice(0, 3)).toEqual(['exec', '--json', '--skip-git-repo-check']);
    expect(args[args.indexOf('--sandbox') + 1]).toBe('read-only');
    const overrides = args.filter((_, i) => args[i - 1] === '-c');
    expect(overrides).toContain('mcp_servers.after-effects.command="C:/Program Files/nodejs/node.exe"');
    expect(overrides).toContain('mcp_servers.after-effects.args=["C:/ae mcp/dist/index.js"]');
    expect(overrides).toContain('mcp_servers.after-effects.env={ AE_MCP_BRIDGE_MODE = "auto" }');
    expect(overrides).toContain('mcp_servers.after-effects.default_tools_approval_mode="approve"');
    expect(args.slice(-3)).toEqual(['-m', 'gpt-5', '-']);
  });

  it('attaches an image where its multi-value flag cannot swallow the stdin "-"', () => {
    const args = codexArgs(SERVER, undefined, IMAGE.path);
    expect(args.slice(0, 4)).toEqual(['exec', '--image', IMAGE.path, '--json']);
    expect(args.at(-1)).toBe('-');
  });

  it('reads MCP tool calls and the final message from the JSON events', async () => {
    const { promise, steps } = runWith(
      'codex',
      `process.stdin.on('data', d => input += d).on('end', () => {
        save();
        out({ type: 'thread.started', thread_id: 'x' });
        out({ type: 'item.started', item: { id: 'i1', type: 'mcp_tool_call', server: 'after-effects', tool: 'ae_add_effect', arguments: { effectName: 'Glow' }, status: 'in_progress' } });
        out({ type: 'item.completed', item: { id: 'i1', type: 'mcp_tool_call', server: 'after-effects', tool: 'ae_add_effect', status: 'failed', error: { message: 'Layer not found' } } });
        out({ type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'Tried to add a glow.' } });
        out({ type: 'turn.completed', usage: {} });
      });`
    );
    await expect(promise).resolves.toBe('Tried to add a glow.');
    expect(steps).toEqual([
      { type: 'tool_call', content: { name: 'ae_add_effect', args: { effectName: 'Glow' } } },
      { type: 'tool_result', content: { name: 'ae_add_effect', result: { error: 'Layer not found' } } }
    ]);
    expect(recorded().input).toBe('Add a title "Hi" ✨');
  });

  it('turns a failed turn into an error', async () => {
    const { promise } = runWith('codex', `out({ type: 'turn.failed', error: { message: '401 Unauthorized' } });`);
    await expect(promise).rejects.toThrow(/401 Unauthorized\nCodex is not signed in/);
  });
});

describe('Antigravity engine (ACP)', () => {
  // Minimal ACP agent shaped like the messages `agy acp` really sends.
  const acpAgent = `
const readline = require('readline');
const log = [];
let promptId;
readline.createInterface({ input: process.stdin }).on('line', line => {
  const msg = JSON.parse(line);
  log.push(msg);
  const reply = result => out({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') reply({ protocolVersion: 1 });
  else if (msg.method === 'session/new') reply({ sessionId: 's1', models: { availableModels: [{ modelId: 'gemini-x' }] } });
  else if (msg.method === 'session/set_model') out({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Unknown model ID: ' + msg.params.modelId } });
  else if (msg.method === 'session/prompt') {
    promptId = msg.id;
    const update = u => out({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update: u } });
    update({ sessionUpdate: 'tool_call', toolCallId: 'c1', name: 'mcp_after-effects_ae_create_text_layer', title: 'Run mcp_after-effects_ae_create_text_layer', status: 'pending', rawInput: { toolSummary: 'Title layer' } });
    out({ jsonrpc: '2.0', id: 'p1', method: 'session/request_permission', params: { sessionId: 's1', toolCall: { name: 'mcp_after-effects_ae_create_text_layer' }, options: [{ optionId: 'allow', kind: 'allow_once' }, { optionId: 'deny', kind: 'reject_once' }] } });
    out({ jsonrpc: '2.0', id: 'p2', method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'c2', name: 'run_command', title: 'Run command: del *' }, options: [{ optionId: 'allow', kind: 'allow_once' }, { optionId: 'deny', kind: 'reject_once' }] } });
    update({ sessionUpdate: 'tool_call_update', toolCallId: 'c2', status: 'failed', content: [{ type: 'content', content: { type: 'text', text: 'user denied permission' } }] });
    out({ jsonrpc: '2.0', id: 'f1', method: 'fs/read_text_file', params: { path: 'C:/secret.txt' } });
  } else if (msg.id === 'f1') {
    update2();
  }
  function update2() {
    const quiet = log.find(m => m.method === 'session/prompt').params.prompt.at(-1).text.endsWith('\\nquiet');
    if (!quiet) out({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Added ' } } } });
    if (!quiet) out({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'the title.' } } } });
    save({ log });
    out({ jsonrpc: '2.0', id: promptId, result: { stopReason: 'end_turn' } });
  }
});
setTimeout(() => {}, 60000);
`;

  it('passes the server per session, allows only After Effects tools, and collects the answer', async () => {
    const { promise, steps } = runWith('antigravity', acpAgent);
    await expect(promise).resolves.toBe('Added the title.');
    const log: any[] = recorded().log;
    const newSession = log.find(m => m.method === 'session/new');
    expect(newSession.params.mcpServers[0]).toMatchObject({ name: 'after-effects', env: [{ name: 'AE_MCP_BRIDGE_MODE', value: 'auto' }] });
    expect(log.find(m => m.id === 'p1').result.outcome).toEqual({ outcome: 'selected', optionId: 'allow' });
    expect(log.find(m => m.id === 'p2').result.outcome).toEqual({ outcome: 'selected', optionId: 'deny' });
    expect(log.find(m => m.id === 'f1').error.code).toBe(-32601); // no file access for the agent
    const promptText = log.find(m => m.method === 'session/prompt').params.prompt[0].text;
    expect(promptText).toMatch(/^You cannot call the After Effects tools listed as Lazy directly.*mcp_after-effects_ae_batch_commands/);
    expect(promptText.endsWith('\nAdd a title "Hi" ✨')).toBe(true);
    expect(steps[0]).toEqual({ type: 'tool_call', content: { name: 'ae_create_text_layer', args: { toolSummary: 'Title layer' } } });
    expect(steps[1].content.result.error).toMatch(/^Blocked/);
    expect(steps.filter(s => s.type === 'tool_result')).toHaveLength(1); // no echo of the block
  });

  it('says why when Antigravity stops with no answer after a block', async () => {
    const { promise } = runWith('antigravity', acpAgent, { prompt: 'quiet' });
    await expect(promise).resolves.toMatch(/^Antigravity stopped without an answer after the panel blocked/);
  });

  it('sends an attached image as an ACP image block', async () => {
    const { promise } = runWith('antigravity', acpAgent, { image: IMAGE });
    await expect(promise).resolves.toBe('Added the title.');
    expect(recorded().log.find((m: any) => m.method === 'session/prompt').params.prompt).toEqual([
      { type: 'image', mimeType: 'image/png', data: 'iVBO' },
      { type: 'text', text: expect.stringMatching(/\nAdd a title "Hi" ✨$/) }
    ]);
  });

  it('lists the available models when the chosen one is unknown', async () => {
    const { promise } = runWith('antigravity', acpAgent, { model: 'nope' });
    await expect(promise).rejects.toThrow('Unknown model ID: nope. Available: gemini-x');
  });
});

describe('finding and starting the CLIs', () => {
  it('runs an npm .cmd shim through Node instead of a shell', () => {
    const shimDir = path.join(dir, 'npm');
    fs.mkdirSync(path.join(shimDir, 'node_modules', '@openai', 'codex', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(shimDir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'), '');
    fs.writeFileSync(
      path.join(shimDir, 'codex.cmd'),
      '@ECHO off\r\nGOTO start\r\n:start\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n'
    );
    const launch = resolveLaunch(path.join(shimDir, 'codex.cmd'));
    expect(launch.command).toBe(process.execPath);
    expect(launch.prefixArgs[0]).toBe(path.join(shimDir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
    expect(resolveLaunch('C:/x/claude.exe')).toEqual({ command: 'C:/x/claude.exe', prefixArgs: [] });

    fs.writeFileSync(path.join(shimDir, 'odd.cmd'), '@echo off\r\nsomething %*');
    expect(() => resolveLaunch(path.join(shimDir, 'odd.cmd'))).toThrow('not a standard npm launcher');
  });

  it('looks in PATH, then in the usual install folders', () => {
    const a = path.join(dir, 'a');
    const b = path.join(dir, 'b');
    fs.mkdirSync(a);
    fs.mkdirSync(b);
    const ext = process.platform === 'win32' ? '.exe' : '';
    fs.writeFileSync(path.join(b, 'agy.exe'), '');
    fs.writeFileSync(path.join(b, 'claude' + ext), '');
    expect(findExecutable('agy', a, [b], 'win32')).toBe(path.join(b, 'agy.exe'));
    expect(findExecutable('claude', [a, b].join(path.delimiter))).toBe(path.join(b, 'claude' + ext));
    expect(findExecutable('codex', a, [b], 'win32')).toBeNull();
  });

  it('says how to install an app that is missing', async () => {
    // Hide this machine's own install folders, which may hold a real Codex.
    vi.spyOn(os, 'homedir').mockReturnValue(dir);
    vi.stubEnv('APPDATA', dir);
    const env = { PATH: dir, Path: undefined } as any;
    await expect(runEngine('codex', { prompt: 'x', onStep: () => {}, shouldStop: () => false, env, cwd: dir })).rejects.toThrow(
      /Codex was not found.*npm install -g @openai\/codex/
    );
  });

  it('drops a Claude Code session\u2019s own variables but keeps user settings', () => {
    const env = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', ANTHROPIC_BASE_URL: 'http://localhost:1', CLAUDE_CODE_GIT_BASH_PATH: 'C:/git/bash.exe', PATH: '/bin' };
    expect(withoutAgentSessionEnv(env)).toEqual({ CLAUDE_CODE_GIT_BASH_PATH: 'C:/git/bash.exe', PATH: '/bin' });
    // Without CLAUDECODE the variables were set by the user.
    expect(withoutAgentSessionEnv({ ANTHROPIC_BASE_URL: 'https://proxy.example' })).toEqual({ ANTHROPIC_BASE_URL: 'https://proxy.example' });
  });

  it('puts the terminal PATH from install time first, under the existing PATH key', () => {
    const env = augmentedEnv('C:/tools', { Path: 'C:/Windows', CLAUDECODE: '1' });
    expect(Object.keys(env).filter(k => k.toUpperCase() === 'PATH')).toEqual(['Path']);
    expect(env.Path!.startsWith('C:/tools')).toBe(true);
    expect(env.CLAUDECODE).toBeUndefined();
  });
});

describe('panel jobs with a sign-in app', () => {
  it('needs no API key and logs the engine steps', async () => {
    const id = '1700000000000-7';
    fs.writeFileSync(path.join(dir, `${id}.job.json`), JSON.stringify({ prompt: 'Make it pop', provider: 'antigravity', apiKey: '', model: 'gemini-x' }));
    let seen: any;
    await runPanelJob(id, {
      dir,
      runEngine: async (engine, run) => {
        seen = { engine, model: run.model, prompt: run.prompt };
        run.onStep({ type: 'tool_call', content: { name: 'ae_add_effect', args: { effectName: 'Glow' } } });
        return '**Done.**';
      }
    });
    expect(seen).toMatchObject({ engine: 'antigravity', model: 'gemini-x' });
    expect(seen.prompt).toContain('Task: Make it pop');
    expect(fs.readFileSync(path.join(dir, `${id}.out`), 'utf8')).toBe('OK\nDone.');
    expect(fs.readFileSync(path.join(dir, `${id}.log`), 'utf8')).toBe('Add effect: Glow\n');
  });

  it('reports Stop from an engine as stopped, and rejects a model name that looks like a flag', async () => {
    const id = '1700000000000-8';
    fs.writeFileSync(path.join(dir, `${id}.job.json`), JSON.stringify({ prompt: 'x', provider: 'claude-code' }));
    await runPanelJob(id, { dir, runEngine: async () => { throw new Error(STOPPED); } });
    expect(fs.readFileSync(path.join(dir, `${id}.out`), 'utf8')).toMatch(/^STOPPED\n/);

    fs.writeFileSync(path.join(dir, `${id}.job.json`), JSON.stringify({ prompt: 'x', provider: 'claude-code', model: '--dangerously-skip-permissions' }));
    await runPanelJob(id, { dir, runEngine: async () => 'never' });
    expect(fs.readFileSync(path.join(dir, `${id}.out`), 'utf8')).toBe('ERROR\nThat model name is not valid.');
  });
});
