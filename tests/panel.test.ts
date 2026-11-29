import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { describeToolCall, friendlyError, plainText, runPanelJob, panelJobsDir } from '../src/agent/panel-job.js';
import { renderPanel, toCommandPath, panelFolders, PANEL_FILE } from '../src/agent/panel-install.js';
import { pngFromAppleScript, saveClipboardImage } from '../src/agent/clipboard-image.js';

const TEMPLATE = fs.readFileSync(path.join(__dirname, '..', 'panel', PANEL_FILE), 'utf8');

describe('panel job runner', () => {
  let dir: string;
  const id = '1700000000000-42';
  const file = (ext: string) => path.join(dir, `${id}${ext}`);
  const writeJob = (job: object) => fs.writeFileSync(file('.job.json'), JSON.stringify(job));
  const job = { prompt: 'Add a title "Hi" ✨', provider: 'anthropic', apiKey: 'sk-test', model: '', context: 'Active composition "Main".' };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-agent-test-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('runs the prompt, logs steps, writes the answer and deletes the job file holding the key', async () => {
    writeJob(job);
    let seen: any;
    await runPanelJob(id, {
      dir,
      createRunner: async () => ({
        run: async (prompt, options) => {
          seen = { prompt, options };
          options!.onStep!({ type: 'tool_call', content: { name: 'ae_create_text_layer', args: { compIdentifier: 'Main', name: 'Title' } } });
          options!.onStep!({ type: 'tool_result', content: { name: 'ae_create_text_layer', result: { success: true } } });
          options!.onStep!({ type: 'tool_call', content: { name: 'ae_add_effect', args: { layerIdentifier: 'Title', effectName: 'Glow' } } });
          options!.onStep!({ type: 'tool_result', content: { name: 'ae_add_effect', result: { error: 'Effect not found\nstack' } } });
          return { finalResponse: 'Added **Title**.', steps: [] };
        }
      })
    });

    expect(fs.existsSync(file('.job.json'))).toBe(false);
    expect(fs.readFileSync(file('.out'), 'utf8')).toBe('OK\nAdded Title.');
    expect(fs.readFileSync(file('.log'), 'utf8')).toBe(
      'Create text layer: Title\nAdd effect: Title, Glow\n   failed: Effect not found\n'
    );
    expect(seen.prompt).toContain('Task: Add a title "Hi" ✨');
    expect(seen.prompt).toContain('What the user has open right now: Active composition "Main".');
    expect(seen.options).toMatchObject({ provider: 'anthropic', apiKey: 'sk-test', model: undefined, maxTurns: 40 });
  });

  it('reads an attached image and passes it with the prompt', async () => {
    const png = path.join(dir, `${id}.image.png`);
    fs.writeFileSync(png, Buffer.from('fake png'));
    writeJob({ ...job, image: png });
    let seen: any;
    await runPanelJob(id, {
      dir,
      createRunner: async () => ({ run: async (prompt, options) => ((seen = { prompt, options }), { finalResponse: 'ok', steps: [] }) })
    });
    expect(seen.options.image).toEqual({ path: png, mediaType: 'image/png', data: Buffer.from('fake png').toString('base64') });
    expect(seen.prompt).toContain('attached an image');
    expect(fs.existsSync(png)).toBe(true); // the panel's copy; the panel deletes it
  });

  it('refuses an image that is not a picture or too big', async () => {
    const run = async (name: string, bytes: number) => {
      const img = path.join(dir, name);
      fs.writeFileSync(img, Buffer.alloc(bytes));
      writeJob({ ...job, image: img });
      await runPanelJob(id, { dir, createRunner: async () => { throw new Error('should not start'); } });
      return fs.readFileSync(file('.out'), 'utf8');
    };
    expect(await run('notes.txt', 10)).toBe('ERROR\nThe image must be a PNG, JPG, WebP or GIF file.');
    expect(await run('huge.jpg', 4 * 1024 * 1024)).toBe('ERROR\nThe image is over 3.75 MB. Attach a smaller or more compressed one.');
  });

  it('reports a missing API key without calling the provider', async () => {
    writeJob({ ...job, apiKey: '  ' });
    let called = false;
    await runPanelJob(id, { dir, createRunner: async () => ({ run: async () => ((called = true), { finalResponse: '', steps: [] }) }) });
    expect(called).toBe(false);
    expect(fs.readFileSync(file('.out'), 'utf8')).toBe('ERROR\nAdd your API key in the Settings tab.');
    expect(fs.existsSync(file('.job.json'))).toBe(false);
  });

  it('stops before the next tool call when the panel asks it to', async () => {
    writeJob(job);
    fs.writeFileSync(file('.stop'), 'stop');
    let ranTool = false;
    await runPanelJob(id, {
      dir,
      createRunner: async () => ({
        run: async (_prompt, options) => {
          options!.onStep!({ type: 'tool_call', content: { name: 'ae_delete_layer', args: {} } });
          ranTool = true;
          return { finalResponse: 'done', steps: [] };
        }
      })
    });
    expect(ranTool).toBe(false);
    expect(fs.readFileSync(file('.out'), 'utf8')).toMatch(/^STOPPED\n/);
    expect(fs.existsSync(file('.stop'))).toBe(false);
  });

  it('turns provider errors into a readable message', async () => {
    writeJob(job);
    await runPanelJob(id, {
      dir,
      createRunner: async () => ({
        run: async () => {
          throw new Error('Anthropic API error (401): {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
        }
      })
    });
    expect(fs.readFileSync(file('.out'), 'utf8')).toBe(
      'ERROR\nAnthropic API error (401): invalid x-api-key Check the API key in the Settings tab.'
    );
  });

  it('reports a missing or broken job file', async () => {
    await runPanelJob(id, { dir });
    expect(fs.readFileSync(file('.out'), 'utf8')).toMatch(/^ERROR\n.*no such file/);
    expect(fs.existsSync(file('.log'))).toBe(true);

    fs.writeFileSync(file('.job.json'), '{"prompt":');
    await runPanelJob(id, { dir });
    expect(fs.readFileSync(file('.out'), 'utf8')).toMatch(/^ERROR\n.*JSON/);
  });

  it('rejects job ids that could escape the jobs folder', async () => {
    await expect(runPanelJob('../evil', { dir })).rejects.toThrow('Invalid job id');
  });

  it('keeps jobs under the home folder', () => {
    expect(panelJobsDir('/home/editor')).toBe(path.join('/home/editor', '.ae-agent', 'jobs'));
  });
});

describe('panel text helpers', () => {
  it('describes tool calls in plain words', () => {
    expect(describeToolCall('ae_add_keyframe', { layerIdentifier: 'Title', propertyPath: ['Transform', 'Opacity'], time: 1 })).toBe(
      'Add keyframe: Title, Transform > Opacity'
    );
    expect(describeToolCall('ae_create_composition', { name: 'Intro' })).toBe('Create composition: Intro');
    expect(describeToolCall('ae_get_project_info')).toBe('Get project info');
    expect(describeToolCall('File mcp/after-effects/ae_create_composition.json')).toBe('File mcp/after-effects/ae_create_composition.json');
    expect(describeToolCall('ae_create_text_layer', { text: 'a\n'.repeat(100) }).length).toBeLessThanOrEqual(100);
  });

  it('explains API errors and leaves other errors alone', () => {
    expect(friendlyError('OpenAI API error (429): {"error":{"message":"Rate limit reached"}}')).toBe(
      'OpenAI API error (429): Rate limit reached The provider is rate limiting or your quota is used up; wait a moment or check your plan.'
    );
    expect(friendlyError('Gemini API error (500): upstream down')).toBe('Gemini API error (500): upstream down');
    expect(friendlyError('After Effects did not respond')).toBe('After Effects did not respond');
    expect(friendlyError('exceeded retry limit, last status: 429 Too Many Requests')).toMatch(/429 Too Many Requests The AI provider is rate limiting/);
  });

  it('strips Markdown from the answer', () => {
    expect(plainText('## Done\nMade **Title** with `wiggle(2, 30)`.')).toBe('Done\nMade Title with wiggle(2, 30).');
  });
});

describe('pasting a clipboard image', () => {
  it('reads the PNG osascript prints, and nothing else', () => {
    expect(pngFromAppleScript('«data PNGf89504E47»\n')).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(pngFromAppleScript('')).toBeUndefined();
    expect(pngFromAppleScript('«data TIFF4D4D»')).toBeUndefined();
  });

  it('says where pasting works', () => {
    expect(() => saveClipboardImage('/tmp/x.png', 'linux')).toThrow('Windows and macOS');
  });
});

describe('panel installer', () => {
  it('bakes the paths into a panel that is valid JavaScript and plain ASCII', () => {
    const out = renderPanel(TEMPLATE, {
      nodePath: 'C:/Program Files/nodejs/node.exe',
      runnerPath: 'C:/after-effects-mcp/dist/agent/panel-cli.js',
      jobsDir: 'C:\\Users\\দীপেশ\\.ae-agent\\jobs'
    });
    expect(out).not.toMatch(/__(NODE_PATH|RUNNER_PATH|JOBS_DIR)__/);
    expect(out).toContain('var NODE_PATH = "C:/Program Files/nodejs/node.exe";');
    expect(out).toContain('var JOBS_DIR = "C:/Users/\\u09a6\\u09c0\\u09aa\\u09c7\\u09b6/.ae-agent/jobs";');
    expect(/[^\x09\x0a\x0d\x20-\x7e]/.test(out)).toBe(false);
    expect(() => new Function(out)).not.toThrow();
  });

  it('refuses a broken template', () => {
    expect(() => renderPanel('var x = 1;', { nodePath: 'a', runnerPath: 'b', jobsDir: 'c' })).toThrow('missing');
  });

  it('makes command-line safe paths', () => {
    expect(toCommandPath('C:\\Program Files\\nodejs\\node.exe', 'win32')).toBe('C:/Program Files/nodejs/node.exe');
    expect(toCommandPath('C:\\Users\\দীপেশ\\x.js', 'win32', () => 'C:\\Users\\D8F2~1\\x.js')).toBe('C:/Users/D8F2~1/x.js');
    expect(() => toCommandPath('C:\\Users\\দীপেশ\\x.js', 'win32', () => null)).toThrow('non-English');
    expect(toCommandPath('/Users/me/after effects/dist/x.js', 'darwin')).toBe('/Users/me/after effects/dist/x.js');
    expect(() => toCommandPath('/Users/me/$HOME/x.js', 'darwin')).toThrow('shell');
  });

  it('finds the ScriptUI Panels folder of each After Effects version', () => {
    const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-appdata-'));
    try {
      for (const d of ['24.1', '25.0', 'Logs']) fs.mkdirSync(path.join(appData, 'Adobe', 'After Effects', d), { recursive: true });
      expect(panelFolders('win32', '/unused', appData).sort()).toEqual([
        path.join(appData, 'Adobe', 'After Effects', '24.1', 'Scripts', 'ScriptUI Panels'),
        path.join(appData, 'Adobe', 'After Effects', '25.0', 'Scripts', 'ScriptUI Panels')
      ]);
      expect(panelFolders('win32', '/unused', path.join(appData, 'missing'))).toEqual([]);
      expect(panelFolders('linux')).toEqual([]);
    } finally {
      fs.rmSync(appData, { recursive: true, force: true });
    }
  });
});
