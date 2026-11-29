/**
 * Runs one prompt typed into the AE Agent panel (panel/AE Agent.jsx) inside After Effects.
 *
 * The panel and this process talk through files in panelJobsDir(), named by a job id:
 *   <id>.job.json  written by the panel; read and deleted at once here (it holds the API key)
 *   <id>.log       one line per step, appended here
 *   <id>.out       written once at the end: "OK", "ERROR" or "STOPPED" on line 1, then the answer or error
 *   <id>.stop      created by the panel's Stop button
 *   <id>.image.<ext>  the panel's copy of an attached image (named in the job's "image"); the panel deletes it
 * Only the job id goes on the command line: After Effects mangles non-ASCII characters there.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { BridgeFactory } from '../bridge/factory.js';
import { ToolRegistry } from '../tools/registry.js';
import { AEAgentRunner, type PromptImage } from './runner.js';
import { SIGN_IN_ENGINES, STOPPED, runEngine, type SignInEngine } from './engines.js';

export const JOB_ID = /^[A-Za-z0-9_-]{1,64}$/;
// Real requests take 20+ tool calls; the CLI's default of 10 cuts them off.
const MAX_TURNS = 40;
const API_PROVIDERS = ['anthropic', 'openai', 'gemini'] as const;
const isSignInEngine = (p: string): p is SignInEngine => (SIGN_IN_ENGINES as readonly string[]).includes(p);
const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
// Anthropic takes at most 5 MB per image, and base64 makes a file a third bigger.
const MAX_IMAGE_BYTES = 3.75 * 1024 * 1024;

const JobSchema = z
  .object({
    prompt: z.string().trim().min(1, 'Type what you want the agent to do.'),
    provider: z.enum([...SIGN_IN_ENGINES, ...API_PROVIDERS]),
    apiKey: z.string().trim().optional(),
    model: z
      .string()
      .trim()
      .optional()
      .transform(v => v || undefined)
      // It becomes a CLI argument: a value starting with "-" would read as a flag.
      .refine(v => v === undefined || /^[A-Za-z0-9][\w.:/@-]{0,99}$/.test(v), 'That model name is not valid.'),
    context: z.string().optional(),
    image: z.string().optional()
  })
  .refine(job => isSignInEngine(job.provider) || !!job.apiKey, { message: 'Add your API key in the Settings tab.' });
type Job = z.infer<typeof JobSchema>;

type Runner = Pick<AEAgentRunner, 'run'>;

export function panelJobsDir(home = os.homedir()): string {
  return path.join(home, '.ae-agent', 'jobs');
}

/** "ae_add_keyframe" + args -> "Add keyframe: Title, Transform > Opacity" */
export function describeToolCall(name: string, args: Record<string, any> = {}): string {
  // Only our own tool names are snake_case ids; other agents' steps (file paths, commands) stay as they are.
  const label = name.startsWith('ae_') ? name.slice(3).replace(/_/g, ' ') : name;
  const target = args.name ?? args.layerIdentifier ?? args.text ?? args.compIdentifier ?? args.compName ?? args.toolSummary;
  const detail = [target, Array.isArray(args.propertyPath) ? args.propertyPath.join(' > ') : undefined, args.effectName]
    .filter(v => v !== undefined && v !== null && v !== '')
    .join(', ')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  return label.charAt(0).toUpperCase() + label.slice(1) + (detail ? `: ${detail}` : '');
}

/** Turns "Anthropic API error (401): {...json...}" into a sentence an editor can act on. */
export function friendlyError(message: string): string {
  const api = message.match(/^(\w+) API error \((\d+)\): ([\s\S]*)$/);
  // Sign-in apps report rate limits in their own words, e.g. Codex: "exceeded retry limit, last status: 429 Too Many Requests".
  if (!api) return /\b429\b/.test(message) ? `${message} The AI provider is rate limiting; wait a moment and run it again.` : message;
  const [, provider, status, body] = api;
  let detail = body.trim();
  try {
    const parsed = JSON.parse(detail);
    detail = parsed?.error?.message || parsed?.message || detail;
  } catch {
    // not JSON; keep the raw text
  }
  const hint =
    status === '401' || status === '403'
      ? ' Check the API key in the Settings tab.'
      : status === '429'
        ? ' The provider is rate limiting or your quota is used up; wait a moment or check your plan.'
        : '';
  return `${provider} API error (${status}): ${detail.slice(0, 400)}${hint}`;
}

/** The panel shows plain text, so drop the Markdown models like to use. */
export function plainText(answer: string): string {
  return answer
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

function buildPrompt(job: Job): string {
  const notes = [
    "You are working inside the user's After Effects through the AE Agent panel.",
    'Work in the project that is open. Do not create, open or close projects unless the user asks.',
    // Agents like Antigravity otherwise try shell commands, and stop the run when the panel refuses them.
    'Use only the After Effects tools (their names start with ae_). Do not run commands, check processes, or change files: the panel refuses them, and a refusal can end the run.',
    job.context ? `What the user has open right now: ${job.context}` : '',
    job.image ? 'The user attached an image with this task; it is part of this message, so there is no file to look for. Use it as the reference for what they want.' : ''
  ].filter(Boolean);
  return `${notes.join('\n')}\n\nTask: ${job.prompt}`;
}

function loadImage(file: string): PromptImage {
  const mediaType = IMAGE_TYPES[path.extname(file).toLowerCase()];
  if (!mediaType) throw new Error('The image must be a PNG, JPG, WebP or GIF file.');
  const bytes = fs.readFileSync(file);
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('The image is over 3.75 MB. Attach a smaller or more compressed one.');
  return { path: file, mediaType, data: bytes.toString('base64') };
}

async function createRunner(): Promise<Runner> {
  const bridge = await BridgeFactory.createBridge({ preferMode: 'auto' });
  return new AEAgentRunner(new ToolRegistry(bridge));
}

export async function runPanelJob(
  jobId: string,
  options: { dir?: string; createRunner?: () => Promise<Runner>; runEngine?: typeof runEngine } = {}
): Promise<void> {
  if (!JOB_ID.test(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  const base = path.join(options.dir ?? panelJobsDir(), jobId);
  const stopFile = `${base}.stop`;
  const log = (line: string) => fs.appendFileSync(`${base}.log`, line + '\n');
  const finish = (status: 'OK' | 'ERROR' | 'STOPPED', text: string) => {
    // Write then rename so the panel never reads a half-written result.
    fs.writeFileSync(`${base}.out.tmp`, `${status}\n${text}`);
    fs.renameSync(`${base}.out.tmp`, `${base}.out`);
  };

  // The panel treats a missing log as "the agent never started".
  fs.writeFileSync(`${base}.log`, '');
  try {
    let raw: string;
    try {
      raw = fs.readFileSync(`${base}.job.json`, 'utf8');
    } finally {
      fs.rmSync(`${base}.job.json`, { force: true }); // holds the API key
    }
    const parsed = JobSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new Error(parsed.error.issues[0].message);
    const job = parsed.data;
    const image = job.image ? loadImage(job.image) : undefined;

    const stopRequested = () => fs.existsSync(stopFile);
    const logStep = (step: { type: string; content: any }) => {
      if (step.type === 'tool_call') {
        log(describeToolCall(step.content.name, step.content.args));
      } else if (step.type === 'tool_result' && step.content.result?.error) {
        log(`   failed: ${String(step.content.result.error).split('\n')[0].slice(0, 160)}`);
      }
    };

    let answer: string;
    if (isSignInEngine(job.provider)) {
      // The user's own Claude Code / Codex / Antigravity sign-in does the work.
      answer = await (options.runEngine ?? runEngine)(job.provider, {
        prompt: buildPrompt(job),
        model: job.model,
        image,
        onStep: logStep,
        shouldStop: stopRequested
      });
    } else {
      const runner = await (options.createRunner ?? createRunner)();
      const result = await runner.run(buildPrompt(job), {
        provider: job.provider,
        apiKey: job.apiKey,
        model: job.model,
        image,
        maxTurns: MAX_TURNS,
        onStep: step => {
          // Throwing here ends the run before the next tool call.
          if (stopRequested()) throw new Error(STOPPED);
          logStep(step);
        }
      });
      answer = result.finalResponse;
    }
    finish('OK', plainText(answer) || 'Done.');
  } catch (err: any) {
    const message = err?.message || String(err);
    if (message === STOPPED) finish('STOPPED', 'Stopped. Steps that already ran stay in the project; undo them one by one.');
    else finish('ERROR', friendlyError(message));
  } finally {
    fs.rmSync(stopFile, { force: true });
  }
}
