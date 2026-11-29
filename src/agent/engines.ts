/**
 * Runs a prompt through an agent CLI the user is already signed in to, so their own Claude, ChatGPT or
 * Google subscription does the work: Claude Code (`claude -p`), Codex (`codex exec`) or Antigravity
 * (`agy acp`). Each one gets this project's MCP server for the run and may use only its tools.
 * We never see or store the user's login.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anthropicContent, type AgentRunOptions, type PromptImage } from './runner.js';
import { augmentedEnv, findExecutable, killTree, readInstallPath, resolveLaunch, startCli, type Launch } from './engine-process.js';

export const SIGN_IN_ENGINES = ['claude-code', 'codex', 'antigravity'] as const;
export type SignInEngine = (typeof SIGN_IN_ENGINES)[number];
export const STOPPED = 'Stopped by user';

const SERVER = 'after-effects';
const MAX_TURNS = 60;

type Step = Parameters<NonNullable<AgentRunOptions['onStep']>>[0];

export interface EngineRun {
  prompt: string;
  model?: string;
  image?: PromptImage;
  onStep: (step: Step) => void;
  shouldStop: () => boolean;
  // For tests: start this instead of looking the CLI up, in this folder, with this environment.
  launch?: Launch;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

export interface McpServer {
  command: string;
  args: string[];
  env: Record<string, string>;
}

const CLIS: Record<SignInEngine, { command: string; label: string; install: string }> = {
  'claude-code': { command: 'claude', label: 'Claude Code', install: 'Install Claude Code from https://claude.com/claude-code' },
  codex: { command: 'codex', label: 'Codex', install: 'Install Codex with: npm install -g @openai/codex' },
  antigravity: { command: 'agy', label: 'Antigravity', install: 'Install Antigravity from https://antigravity.google' }
};

/** Where installers put these CLIs, for when PATH does not include them. */
function commonDirs(): string[] {
  const home = os.homedir();
  const dirs = [path.join(home, '.local', 'bin'), path.join(home, '.gemini', 'bin')];
  if (process.platform === 'win32') {
    if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'));
  } else {
    dirs.push('/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.npm-global', 'bin'));
  }
  return dirs;
}

export function afterEffectsServer(): McpServer {
  const index = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js');
  return { command: process.execPath, args: [index], env: { AE_MCP_BRIDGE_MODE: 'auto' } };
}

export function locateCli(engine: SignInEngine, env: NodeJS.ProcessEnv): Launch | null {
  const pathKey = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
  const file = findExecutable(CLIS[engine].command, (pathKey && env[pathKey]) || '', commonDirs());
  return file ? resolveLaunch(file) : null;
}

/** Tool names arrive as mcp__after-effects__ae_x (Claude), ae_x (Codex) or mcp_after-effects_ae_x (Antigravity). */
function toolName(name: string): string {
  return name.replace(new RegExp(`^mcp_+${SERVER}_+`), '');
}

function isOurTool(name: unknown): boolean {
  return typeof name === 'string' && new RegExp(`^mcp_+${SERVER}_+`).test(name);
}

function parseJson(line: string): any {
  try {
    return JSON.parse(line);
  } catch {
    return null; // CLIs sometimes print plain log lines
  }
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(c => (typeof c === 'string' ? c : c?.text ?? c?.content?.text ?? '')).join(' ').trim();
  return '';
}

function withSignInHint(engine: SignInEngine, message: string): string {
  const cli = CLIS[engine];
  return /log ?in|logged|sign ?in|auth|credential|api key|\b401\b|unauthori/i.test(message)
    ? `${message}\n${cli.label} is not signed in on this computer. Open a terminal, run \`${cli.command}\`, and sign in.`
    : message;
}

function workspaceDir(): string {
  // An empty folder, so the agent has no project files to wander into.
  const dir = path.join(os.homedir(), '.ae-agent', 'workspace');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function runLines(
  launch: Launch,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input: string; onLine: (line: string) => void; shouldStop: () => boolean }
) {
  const cli = startCli(launch, args, options);
  let stopped = false;
  const timer = setInterval(() => {
    if (!stopped && options.shouldStop()) {
      stopped = true;
      killTree(cli.child);
    }
  }, 300);
  try {
    const code = await cli.exited;
    return { code, stderr: cli.stderrTail(), stopped };
  } finally {
    clearInterval(timer);
  }
}

// ---------- Claude Code ----------

export function claudeArgs(server: McpServer, model?: string): string[] {
  return [
    '-p',
    '--input-format', 'stream-json', // so the prompt can carry an image
    '--output-format', 'stream-json',
    '--verbose', // stream-json requires it
    '--restricted', // no command-running tools, and none of the user's hooks or settings
    '--tools', '', // no built-in tools at all
    '--strict-mcp-config',
    '--mcp-config', JSON.stringify({ mcpServers: { [SERVER]: server } }),
    '--allowedTools', `mcp__${SERVER}`,
    '--permission-mode', 'dontAsk', // anything not allowed above is refused, never asked
    '--no-session-persistence',
    '--max-turns', String(MAX_TURNS),
    ...(model ? ['--model', model] : [])
  ];
}

async function runClaude(launch: Launch, run: EngineRun, env: NodeJS.ProcessEnv, cwd: string): Promise<string> {
  let final: { text: string; isError: boolean; subtype?: string } | undefined;
  const names = new Map<string, string>();
  const onLine = (line: string) => {
    const event = parseJson(line);
    if (event?.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type !== 'tool_use') continue;
        names.set(block.id, toolName(block.name));
        run.onStep({ type: 'tool_call', content: { name: toolName(block.name), args: block.input ?? {} } });
      }
    } else if (event?.type === 'user') {
      for (const block of event.message?.content ?? []) {
        if (block.type === 'tool_result' && block.is_error) {
          run.onStep({ type: 'tool_result', content: { name: names.get(block.tool_use_id) ?? '', result: { error: textOf(block.content) || 'failed' } } });
        }
      }
    } else if (event?.type === 'result') {
      final = { text: String(event.result ?? ''), isError: !!event.is_error || event.subtype !== 'success', subtype: event.subtype };
    }
  };
  const input = JSON.stringify({ type: 'user', message: { role: 'user', content: anthropicContent(run.prompt, run.image) } }) + '\n';
  const { code, stderr, stopped } = await runLines(launch, claudeArgs(afterEffectsServer(), run.model), {
    cwd, env, input, onLine, shouldStop: run.shouldStop
  });
  if (stopped) throw new Error(STOPPED);
  if (final && !final.isError) return final.text;
  if (final?.subtype === 'error_max_turns') throw new Error(`Claude Code stopped after ${MAX_TURNS} steps without finishing.`);
  throw new Error(withSignInHint('claude-code', final?.text || stderr || `Claude Code exited with code ${code}.`));
}

// ---------- Codex ----------

export function codexArgs(server: McpServer, model?: string, imagePath?: string): string[] {
  const key = `mcp_servers.${SERVER}`;
  const toml = (s: string) => JSON.stringify(s); // JSON string escapes are valid TOML basic strings
  const env = Object.entries(server.env).map(([k, v]) => `${k} = ${toml(v)}`).join(', ');
  return [
    'exec',
    // --image takes several values, so it goes before a flag, where it stops, not before the final "-".
    ...(imagePath ? ['--image', imagePath] : []),
    '--json', '--skip-git-repo-check',
    '--sandbox', 'read-only',
    '-c', `${key}.command=${toml(server.command)}`,
    '-c', `${key}.args=[${server.args.map(toml).join(', ')}]`,
    '-c', `${key}.env={ ${env} }`,
    // exec cannot ask, so MCP calls are cancelled unless pre-approved; approve only this server's tools.
    '-c', `${key}.default_tools_approval_mode="approve"`,
    '-c', `${key}.startup_timeout_sec=30`,
    '-c', `${key}.tool_timeout_sec=3600`, // renders run long
    '-c', 'features.shell_tool=false',
    ...(model ? ['-m', model] : []),
    '-' // prompt on stdin
  ];
}

async function runCodex(launch: Launch, run: EngineRun, env: NodeJS.ProcessEnv, cwd: string): Promise<string> {
  let answer = '';
  let failure = '';
  const started = new Set<string>();
  const onLine = (line: string) => {
    const event = parseJson(line);
    const item = event?.item;
    if (item?.type === 'mcp_tool_call' && (event.type === 'item.started' || event.type === 'item.completed')) {
      const name = toolName(String(item.tool ?? ''));
      if (!started.has(item.id)) {
        started.add(item.id);
        const args = typeof item.arguments === 'string' ? parseJson(item.arguments) : item.arguments;
        run.onStep({ type: 'tool_call', content: { name, args: args ?? {} } });
      }
      if (event.type === 'item.completed' && (item.status === 'failed' || item.error || item.result?.is_error || item.result?.isError)) {
        run.onStep({ type: 'tool_result', content: { name, result: { error: item.error?.message || textOf(item.result?.content) || 'failed' } } });
      }
    } else if (event?.type === 'item.completed' && item?.type === 'agent_message') {
      answer = String(item.text ?? '');
    } else if (event?.type === 'turn.failed') {
      failure = event.error?.message || 'Codex could not finish.';
    } else if (event?.type === 'error') {
      failure = event.message || 'Codex reported an error.';
    }
  };
  const { code, stderr, stopped } = await runLines(launch, codexArgs(afterEffectsServer(), run.model, run.image?.path), {
    cwd, env, input: run.prompt, onLine, shouldStop: run.shouldStop
  });
  if (stopped) throw new Error(STOPPED);
  if (failure) throw new Error(withSignInHint('codex', failure));
  if (code !== 0) throw new Error(withSignInHint('codex', stderr || `Codex exited with code ${code}.`));
  return answer;
}

// ---------- Antigravity (Agent Client Protocol over stdio) ----------

// Antigravity only declares an MCP server's smallest tools; in ACP sessions the rest ("Lazy") cannot be called,
// so ae_batch_commands, kept small enough to stay callable, runs them.
const LAZY_TOOLS_NOTE = `You cannot call the After Effects tools listed as Lazy directly. To use one, read its schema file (<toolName>.json in the ${SERVER} MCP folder) with read_file, then run it through mcp_${SERVER}_ae_batch_commands, e.g. {"commands":[{"tool":"ae_create_composition","args":{"name":"Main"}}]}.`;

async function runAntigravity(launch: Launch, run: EngineRun, env: NodeJS.ProcessEnv, cwd: string): Promise<string> {
  const server = afterEffectsServer();
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  const seen = new Set<string>();
  const blocked = new Set<string>();
  let nextId = 1;
  let answer = '';
  let sessionId: string | undefined;
  let stopped = false;

  const send = (msg: object) => cli.child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  const request = (method: string, params: object) =>
    new Promise<any>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });

  const onLine = (line: string) => {
    const msg = parseJson(line);
    if (!msg) return;
    if (!msg.method && pending.has(msg.id)) {
      const p = pending.get(msg.id)!;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    } else if (msg.method === 'session/update') {
      const u = msg.params?.update ?? {};
      const label = isOurTool(u.name) ? toolName(u.name) : String(u.title ?? u.name ?? 'Antigravity tool');
      if ((u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') && u.toolCallId && !seen.has(u.toolCallId)) {
        seen.add(u.toolCallId);
        run.onStep({ type: 'tool_call', content: { name: label, args: u.rawInput ?? {} } });
      }
      // A blocked action already logged its own reason; skip Antigravity's echo of it.
      if (u.sessionUpdate === 'tool_call_update' && u.status === 'failed' && !blocked.has(u.toolCallId)) {
        run.onStep({ type: 'tool_result', content: { name: label, result: { error: textOf(u.content) || 'failed' } } });
      }
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') answer += u.content.text;
    } else if (msg.method === 'session/request_permission' && msg.id !== undefined) {
      // Allow this project's After Effects tools; refuse anything else (commands, file edits).
      const toolCall = msg.params?.toolCall ?? {};
      const allow = isOurTool(toolCall.name);
      const option = (msg.params?.options ?? []).find((o: any) => o.kind === (allow ? 'allow_once' : 'reject_once'));
      send({ id: msg.id, result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } } });
      if (!allow) {
        blocked.add(toolCall.toolCallId ?? '');
        run.onStep({ type: 'tool_result', content: { name: String(toolCall.title ?? toolCall.name), result: { error: 'Blocked: the panel only lets the agent use After Effects tools.' } } });
      }
    } else if (msg.method && msg.id !== undefined) {
      send({ id: msg.id, error: { code: -32601, message: `${msg.method} is not supported by the AE Agent panel` } });
    }
  };

  const cli = startCli(launch, ['acp'], { cwd, env, onLine });
  const timer = setInterval(() => {
    if (stopped || !run.shouldStop()) return;
    stopped = true;
    if (sessionId) send({ method: 'session/cancel', params: { sessionId } });
    setTimeout(() => killTree(cli.child), 3000).unref();
  }, 300);
  const exitedEarly = cli.exited.then(code => {
    throw new Error(`Antigravity exited unexpectedly (code ${code}). ${cli.stderrTail()}`.trim());
  });

  try {
    const work = (async () => {
      await request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
      const session = await request('session/new', {
        cwd,
        mcpServers: [{ name: SERVER, command: server.command, args: server.args, env: Object.entries(server.env).map(([name, value]) => ({ name, value })) }]
      });
      sessionId = session.sessionId;
      if (run.model) {
        await request('session/set_model', { sessionId, modelId: run.model }).catch((err: Error) => {
          const ids = (session.models?.availableModels ?? []).map((m: any) => m.modelId).join(', ');
          throw new Error(`${err.message}${ids ? `. Available: ${ids}` : ''}`);
        });
      }
      const image = run.image ? [{ type: 'image', mimeType: run.image.mediaType, data: run.image.data }] : [];
      return request('session/prompt', { sessionId, prompt: [...image, { type: 'text', text: `${LAZY_TOOLS_NOTE}
${run.prompt}` }] });
    })();
    const result = await Promise.race([work, exitedEarly]);
    if (stopped || result?.stopReason === 'cancelled') throw new Error(STOPPED);
    if (answer.trim()) return answer.trim();
    return blocked.size
      ? 'Antigravity stopped without an answer after the panel blocked an action outside After Effects. Run it again.'
      : `Antigravity finished (${result?.stopReason ?? 'no reply'}).`;
  } catch (err: any) {
    if (stopped) throw new Error(STOPPED);
    throw new Error(withSignInHint('antigravity', err?.message || String(err)));
  } finally {
    clearInterval(timer);
    killTree(cli.child);
  }
}

export async function runEngine(engine: SignInEngine, run: EngineRun): Promise<string> {
  const env = run.env ?? augmentedEnv(readInstallPath());
  const launch = run.launch ?? locateCli(engine, env);
  if (!launch) {
    const cli = CLIS[engine];
    throw new Error(`${cli.label} was not found on this computer. ${cli.install}, run \`${cli.command}\` once in a terminal to sign in, then run npm run install-panel again.`);
  }
  const cwd = run.cwd ?? workspaceDir();
  if (engine === 'claude-code') return runClaude(launch, run, env, cwd);
  if (engine === 'codex') return runCodex(launch, run, env, cwd);
  return runAntigravity(launch, run, env, cwd);
}
