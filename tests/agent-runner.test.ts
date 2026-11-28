import { describe, it, expect, vi } from 'vitest';
import { AEAgentRunner } from '../src/agent/runner.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { MockAEBridge } from '../src/bridge/mock-bridge.js';

describe('AEAgentRunner Multi-Provider', () => {
  it('should throw if no API key is provided for detected provider', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const oldOpenAi = process.env['OPENAI_API_KEY'];
    const oldAnthropic = process.env['ANTHROPIC_API_KEY'];
    const oldGemini = process.env['GEMINI_API_KEY'];

    delete process.env['OPENAI_API_KEY'];
    delete process.env['ANTHROPIC_API_KEY'];
    delete process.env['GEMINI_API_KEY'];

    await expect(runner.run('Create a comp')).rejects.toThrow('API key not found');

    if (oldOpenAi) process.env['OPENAI_API_KEY'] = oldOpenAi;
    if (oldAnthropic) process.env['ANTHROPIC_API_KEY'] = oldAnthropic;
    if (oldGemini) process.env['GEMINI_API_KEY'] = oldGemini;
  });

  it('should run OpenAI provider flow with tool calls and final answer', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const stepsReceived: any[] = [];
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'ae_create_composition',
                      arguments: JSON.stringify({ name: 'Agent Comp', width: 1920, height: 1080, duration: 10, frameRate: 30 })
                    }
                  }
                ]
              }
            }
          ]
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'I have created the composition "Agent Comp" successfully.'
              }
            }
          ]
        })
      });

    vi.stubGlobal('fetch', mockFetch);

    const result = await runner.run('Create a composition called Agent Comp', {
      apiKey: 'test-sk-key',
      provider: 'openai',
      onStep: (step) => stepsReceived.push(step)
    });

    expect(result.finalResponse).toContain('Agent Comp');
    expect(stepsReceived.some(s => s.type === 'tool_call')).toBe(true);
    expect(stepsReceived.some(s => s.type === 'tool_result')).toBe(true);
    expect(stepsReceived.some(s => s.type === 'answer')).toBe(true);

    vi.unstubAllGlobals();
  });

  it('should handle OpenAI API error response', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'Invalid API key'
    });

    vi.stubGlobal('fetch', mockFetch);

    await expect(
      runner.run('test', { apiKey: 'bad-key', provider: 'openai' })
    ).rejects.toThrow('OpenAI API error (401)');

    vi.unstubAllGlobals();
  });

  it('should run Anthropic provider flow with tool calls and answer', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [
            {
              type: 'tool_use',
              id: 'toolu_1',
              name: 'ae_create_composition',
              input: { name: 'Anthropic Comp', width: 1080, height: 1080, duration: 5, frameRate: 30 }
            }
          ]
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [
            {
              type: 'text',
              text: 'Comp created via Claude.'
            }
          ]
        })
      });

    vi.stubGlobal('fetch', mockFetch);

    const result = await runner.run('Create square comp', {
      apiKey: 'test-anthropic-key',
      provider: 'anthropic'
    });

    expect(result.finalResponse).toBe('Comp created via Claude.');

    vi.unstubAllGlobals();
  });

  it('should handle Anthropic API error', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      text: async () => 'Rate limit exceeded'
    });

    vi.stubGlobal('fetch', mockFetch);

    await expect(
      runner.run('test', { apiKey: 'key', provider: 'anthropic' })
    ).rejects.toThrow('Anthropic API error (429)');

    vi.unstubAllGlobals();
  });

  it('should run Gemini provider flow with function calls and answer', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: 'ae_create_composition',
                      args: { name: 'Gemini Comp', width: 1920, height: 1080, duration: 10, frameRate: 30 }
                    }
                  }
                ]
              }
            }
          ]
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Finished by Gemini.'
                  }
                ]
              }
            }
          ]
        })
      });

    vi.stubGlobal('fetch', mockFetch);

    const result = await runner.run('Create Gemini comp', {
      apiKey: 'test-gemini-key',
      provider: 'gemini'
    });

    expect(result.finalResponse).toBe('Finished by Gemini.');

    vi.unstubAllGlobals();
  });

  it('should handle Gemini API error', async () => {
    const bridge = new MockAEBridge();
    const registry = new ToolRegistry(bridge);
    const runner = new AEAgentRunner(registry);

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'Invalid parameter'
    });

    vi.stubGlobal('fetch', mockFetch);

    await expect(
      runner.run('test', { apiKey: 'key', provider: 'gemini' })
    ).rejects.toThrow('Gemini API error (400)');

    vi.unstubAllGlobals();
  });
});

describe('AEAgentRunner provider details', () => {
  const ok = (body: any) => ({ ok: true, json: async () => body });

  it('answers every Gemini function call and keeps the API key out of the URL', async () => {
    const runner = new AEAgentRunner(new ToolRegistry(new MockAEBridge()));
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        ok({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'ae_create_composition', args: { name: 'A' } } },
                  { functionCall: { name: 'ae_list_compositions', args: {} } }
                ]
              }
            }
          ]
        })
      )
      .mockResolvedValueOnce(ok({ candidates: [{ content: { role: 'model', parts: [{ text: 'done' }] } }] }));
    vi.stubGlobal('fetch', mockFetch);

    const res = await runner.run('two things', { provider: 'gemini', apiKey: 'secret-key' });
    expect(res.finalResponse).toBe('done');

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).not.toContain('secret-key');
    expect(init.headers['x-goog-api-key']).toBe('secret-key');
    expect(JSON.parse(init.body).tools[0].function_declarations[0].parametersJsonSchema.type).toBe('object');

    const replyParts = JSON.parse(mockFetch.mock.calls[1][1].body).contents[2].parts;
    expect(replyParts.map((p: any) => p.functionResponse.name)).toEqual(['ae_create_composition', 'ae_list_compositions']);
    vi.unstubAllGlobals();
  });

  it('sends exported frames to Anthropic as images and flags tool errors', async () => {
    const registry = new ToolRegistry(new MockAEBridge());
    vi.spyOn(registry, 'executeTool')
      .mockResolvedValueOnce({ outputPath: 'f.png', imageBase64: 'QUJD' })
      .mockRejectedValueOnce(new Error('Composition not found: X'));
    const runner = new AEAgentRunner(registry);
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        ok({
          content: [
            { type: 'tool_use', id: 't1', name: 'ae_export_frame', input: {} },
            { type: 'tool_use', id: 't2', name: 'ae_get_composition', input: {} }
          ]
        })
      )
      .mockResolvedValueOnce(ok({ content: [{ type: 'text', text: 'looks good' }] }));
    vi.stubGlobal('fetch', mockFetch);

    await runner.run('check it', { provider: 'anthropic', apiKey: 'k' });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.model).toBe('claude-sonnet-5-5');

    const results = JSON.parse(mockFetch.mock.calls[1][1].body).messages[2].content;
    expect(results[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } });
    expect(results[0].content[1].text).not.toContain('QUJD');
    expect(results[1].is_error).toBe(true);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('puts an attached image in the first message, in each provider’s format', async () => {
    const image = { path: 'ref.png', mediaType: 'image/png', data: 'iVBO' };
    const replies = {
      openai: { choices: [{ message: { role: 'assistant', content: 'ok' } }] },
      anthropic: { content: [{ type: 'text', text: 'ok' }] },
      gemini: { candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }] }
    };
    const firstMessage = async (provider: keyof typeof replies) => {
      const mockFetch = vi.fn().mockResolvedValueOnce(ok(replies[provider]));
      vi.stubGlobal('fetch', mockFetch);
      await new AEAgentRunner(new ToolRegistry(new MockAEBridge())).run('match this', { provider, apiKey: 'k', image });
      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      return provider === 'gemini' ? body.contents[0].parts : provider === 'openai' ? body.messages[1].content : body.messages[0].content;
    };

    expect(await firstMessage('openai')).toEqual([
      { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBO' } },
      { type: 'text', text: 'match this' }
    ]);
    expect(await firstMessage('anthropic')).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBO' } },
      { type: 'text', text: 'match this' }
    ]);
    expect(await firstMessage('gemini')).toEqual([{ inline_data: { mime_type: 'image/png', data: 'iVBO' } }, { text: 'match this' }]);
    vi.unstubAllGlobals();
  });

  it('never sends base64 frames to OpenAI as text', async () => {
    const registry = new ToolRegistry(new MockAEBridge());
    vi.spyOn(registry, 'executeTool').mockResolvedValueOnce({ outputPath: 'f.png', imageBase64: 'QUJD' });
    const runner = new AEAgentRunner(registry);
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        ok({
          choices: [
            { message: { role: 'assistant', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'ae_export_frame', arguments: 'not json' } }] } }
          ]
        })
      )
      .mockResolvedValueOnce(ok({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }));
    vi.stubGlobal('fetch', mockFetch);

    await runner.run('x', { provider: 'openai', apiKey: 'k' });
    const toolMsg = JSON.parse(mockFetch.mock.calls[1][1].body).messages[3];
    expect(toolMsg.role).toBe('tool');
    expect(toolMsg.content).not.toContain('QUJD');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
