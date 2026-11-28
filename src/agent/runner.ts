import { ToolRegistry } from '../tools/registry.js';

/** Frames come back as base64 PNGs; keep them out of JSON text sent to the model. */
function splitImage(result: any): { data: any; image?: string } {
  if (result && typeof result === 'object' && typeof result.imageBase64 === 'string') {
    const { imageBase64, ...rest } = result;
    return { data: rest, image: imageBase64 };
  }
  return { data: result ?? null };
}

/** A picture the user attached to the prompt, as base64. */
export interface PromptImage {
  path: string;
  mediaType: string;
  data: string;
}

/** The prompt and its image as Anthropic message content; Claude Code's stream-json input takes the same shape. */
export function anthropicContent(prompt: string, image?: PromptImage): any {
  // Claude reads images best when they come before the text.
  return image
    ? [{ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } }, { type: 'text', text: prompt }]
    : prompt;
}

export interface AgentRunOptions {
  apiKey?: string;
  provider?: 'openai' | 'anthropic' | 'gemini';
  model?: string;
  systemPrompt?: string;
  maxTurns?: number;
  image?: PromptImage;
  onStep?: (step: { type: 'thought' | 'tool_call' | 'tool_result' | 'answer'; content: any }) => void;
}

export class AEAgentRunner {
  private registry: ToolRegistry;

  constructor(registry: ToolRegistry) {
    this.registry = registry;
  }

  public async run(prompt: string, options: AgentRunOptions = {}): Promise<{ finalResponse: string; steps: any[] }> {
    const provider = options.provider || this.detectProvider();
    const apiKey = options.apiKey || this.getApiKeyForProvider(provider);

    if (!apiKey) {
      throw new Error(
        `API key not found for provider "${provider}". Please set OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY, or pass apiKey in options.`
      );
    }

    const systemPrompt =
      options.systemPrompt ||
      `You are an expert Adobe After Effects Motion Graphics Technical Director and Motion Designer.
You have direct access to After Effects via MCP tools to create and modify compositions, layers, keyframes, expressions, and effects.
Always plan your motion hierarchy:
1. Create or inspect the composition.
2. Add layers with proper timing and transforms.
3. Apply animation, keyframes, and expressions.
4. Add effects with tailored parameters.
5. Provide clear, professional summaries of what you created.`;

    const tools = this.registry.getToolsList();
    const steps: any[] = [];
    const maxTurns = options.maxTurns || 10;

    if (provider === 'openai') {
      return await this.runOpenAI(prompt, apiKey, options.model || 'gpt-4o', systemPrompt, tools, steps, maxTurns, options.onStep, options.image);
    } else if (provider === 'anthropic') {
      return await this.runAnthropic(prompt, apiKey, options.model || 'claude-sonnet-5-5', systemPrompt, tools, steps, maxTurns, options.onStep, options.image);
    } else {
      return await this.runGemini(prompt, apiKey, options.model || 'gemini-2.5-pro', systemPrompt, tools, steps, maxTurns, options.onStep, options.image);
    }
  }

  private detectProvider(): 'openai' | 'anthropic' | 'gemini' {
    if (process.env['OPENAI_API_KEY']) return 'openai';
    if (process.env['ANTHROPIC_API_KEY']) return 'anthropic';
    if (process.env['GEMINI_API_KEY']) return 'gemini';
    return 'openai';
  }

  private getApiKeyForProvider(provider: string): string | undefined {
    if (provider === 'openai') return process.env['OPENAI_API_KEY'];
    if (provider === 'anthropic') return process.env['ANTHROPIC_API_KEY'];
    if (provider === 'gemini') return process.env['GEMINI_API_KEY'];
    return undefined;
  }

  private async runOpenAI(
    prompt: string,
    apiKey: string,
    model: string,
    systemPrompt: string,
    tools: any[],
    steps: any[],
    maxTurns: number,
    onStep?: (step: any) => void,
    image?: PromptImage
  ): Promise<{ finalResponse: string; steps: any[] }> {
    const formattedTools = tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema
      }
    }));

    const messages: any[] = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: image
          ? [{ type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.data}` } }, { type: 'text', text: prompt }]
          : prompt
      }
    ];

    for (let turn = 0; turn < maxTurns; turn++) {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages,
          tools: formattedTools
        })
      });

      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`OpenAI API error (${resp.status}): ${errText}`);
      }

      const data: any = await resp.json();
      const choice = data.choices[0];
      const message = choice.message;
      messages.push(message);

      if (message.tool_calls && message.tool_calls.length > 0) {
        for (const toolCall of message.tool_calls) {
          const fnName = toolCall.function.name;
          let fnArgs: any = {};
          try {
            fnArgs = JSON.parse(toolCall.function.arguments);
          } catch {
            fnArgs = {};
          }

          const callStep = { type: 'tool_call', content: { name: fnName, args: fnArgs } };
          steps.push(callStep);
          onStep?.(callStep);

          let toolResult: any;
          try {
            toolResult = await this.registry.executeTool(fnName, fnArgs);
          } catch (err: any) {
            toolResult = { error: err?.message || String(err) };
          }

          const resultStep = { type: 'tool_result', content: { name: fnName, result: toolResult } };
          steps.push(resultStep);
          onStep?.(resultStep);

          messages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(splitImage(toolResult).data)
          });
        }
      } else {
        const finalAnswer = message.content || '';
        const answerStep = { type: 'answer', content: finalAnswer };
        steps.push(answerStep);
        onStep?.(answerStep);
        return { finalResponse: finalAnswer, steps };
      }
    }

    return { finalResponse: 'Maximum interaction turns reached.', steps };
  }

  private async runAnthropic(
    prompt: string,
    apiKey: string,
    model: string,
    systemPrompt: string,
    tools: any[],
    steps: any[],
    maxTurns: number,
    onStep?: (step: any) => void,
    image?: PromptImage
  ): Promise<{ finalResponse: string; steps: any[] }> {
    const formattedTools = tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema
    }));

    const messages: any[] = [{ role: 'user', content: anthropicContent(prompt, image) }];

    for (let turn = 0; turn < maxTurns; turn++) {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          system: systemPrompt,
          messages,
          tools: formattedTools,
          max_tokens: 4096
        })
      });

      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`Anthropic API error (${resp.status}): ${errText}`);
      }

      const data: any = await resp.json();
      messages.push({ role: 'assistant', content: data.content });

      const toolUseBlocks = data.content.filter((b: any) => b.type === 'tool_use');

      if (toolUseBlocks.length > 0) {
        const toolResults: any[] = [];
        for (const block of toolUseBlocks) {
          const fnName = block.name;
          const fnArgs = block.input || {};

          const callStep = { type: 'tool_call', content: { name: fnName, args: fnArgs } };
          steps.push(callStep);
          onStep?.(callStep);

          let toolResult: any;
          let isError = false;
          try {
            toolResult = await this.registry.executeTool(fnName, fnArgs);
          } catch (err: any) {
            toolResult = { error: err?.message || String(err) };
            isError = true;
          }

          const resultStep = { type: 'tool_result', content: { name: fnName, result: toolResult } };
          steps.push(resultStep);
          onStep?.(resultStep);

          const { data: resultData, image } = splitImage(toolResult);
          const text = JSON.stringify(resultData);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: isError,
            content: image
              ? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: image } }, { type: 'text', text }]
              : text
          });
        }
        messages.push({ role: 'user', content: toolResults });
      } else {
        const textBlock = data.content.find((b: any) => b.type === 'text');
        const finalAnswer = textBlock ? textBlock.text : '';
        const answerStep = { type: 'answer', content: finalAnswer };
        steps.push(answerStep);
        onStep?.(answerStep);
        return { finalResponse: finalAnswer, steps };
      }
    }

    return { finalResponse: 'Maximum interaction turns reached.', steps };
  }

  private async runGemini(
    prompt: string,
    apiKey: string,
    model: string,
    systemPrompt: string,
    tools: any[],
    steps: any[],
    maxTurns: number,
    onStep?: (step: any) => void,
    image?: PromptImage
  ): Promise<{ finalResponse: string; steps: any[] }> {
    // Standard Gemini function calling REST API
    const functionDeclarations = tools.map((t) => ({
      name: t.name,
      description: t.description,
      parametersJsonSchema: t.inputSchema
    }));

    const contents: any[] = [
      { role: 'user', parts: [...(image ? [{ inline_data: { mime_type: image.mediaType, data: image.data } }] : []), { text: prompt }] }
    ];

    for (let turn = 0; turn < maxTurns; turn++) {
      // Key goes in a header, not the URL, so it never lands in proxy or error logs.
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [{ function_declarations: functionDeclarations }]
        })
      });

      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`Gemini API error (${resp.status}): ${errText}`);
      }

      const data: any = await resp.json();
      const candidate = data.candidates?.[0];
      const content = candidate?.content;
      if (!content) {
        throw new Error('No content returned from Gemini');
      }

      contents.push(content);

      const functionCalls = (content.parts || []).filter((p: any) => p.functionCall);
      if (functionCalls.length > 0) {
        // Gemini may ask for several calls at once and expects a response for each.
        const responses: any[] = [];
        for (const part of functionCalls) {
          const fnName = part.functionCall.name;
          const fnArgs = part.functionCall.args || {};

          const callStep = { type: 'tool_call', content: { name: fnName, args: fnArgs } };
          steps.push(callStep);
          onStep?.(callStep);

          let toolResult: any;
          try {
            toolResult = await this.registry.executeTool(fnName, fnArgs);
          } catch (err: any) {
            toolResult = { error: err?.message || String(err) };
          }

          const resultStep = { type: 'tool_result', content: { name: fnName, result: toolResult } };
          steps.push(resultStep);
          onStep?.(resultStep);

          responses.push({ functionResponse: { name: fnName, response: { output: splitImage(toolResult).data } } });
        }
        contents.push({ role: 'user', parts: responses });
      } else {
        const textPart = content.parts?.find((p: any) => p.text);
        const finalAnswer = textPart ? textPart.text : '';
        const answerStep = { type: 'answer', content: finalAnswer };
        steps.push(answerStep);
        onStep?.(answerStep);
        return { finalResponse: finalAnswer, steps };
      }
    }

    return { finalResponse: 'Maximum interaction turns reached.', steps };
  }
}
