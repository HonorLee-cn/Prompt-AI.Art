import { getSiteSettings, type LlmCapability, type LlmConfigSettings } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';
import { decryptSecret } from '../lib/crypto';

export interface AiConfig {
  id: string;
  label: string;
  enabled: boolean;
  baseUrl: string | null;
  apiKey: string | null;
  model: string | null;
  reverse: boolean;
  translate: boolean;
  reasoningEffort: string | null;
  reversePrompt: string | null;
  translationPrompt: string | null;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

function runtimeLlmConfig(
  config: LlmConfigSettings,
  reversePrompt: string | null,
  translationPrompt: string | null,
): AiConfig {
  const apiKey = config.apiKeyEnc ? decryptSecret(config.apiKeyEnc) : null;
  return {
    id: config.id,
    label: config.label,
    enabled: Boolean(config.baseUrl && config.model && apiKey),
    baseUrl: config.baseUrl.replace(/\/+$/, ''),
    apiKey,
    model: config.model,
    reverse: config.reverse,
    translate: config.translate,
    reasoningEffort: config.reasoningEffort,
    reversePrompt,
    translationPrompt,
  };
}

export async function getLlmConfigs(task?: LlmCapability): Promise<AiConfig[]> {
  const settings = await getSiteSettings();
  return settings.llmConfigs
    .filter(
      (config) =>
        config.enabled &&
        (!task || (task === 'reverse' ? config.reverse : config.translate)),
    )
    .map((config) => runtimeLlmConfig(config, settings.reversePrompt, settings.translationPrompt))
    .filter((config) => config.enabled);
}

export async function getLlmConfigById(id: string): Promise<AiConfig | null> {
  const settings = await getSiteSettings();
  const config = settings.llmConfigs.find((item) => item.id === id);
  if (!config) return null;
  return runtimeLlmConfig(config, settings.reversePrompt, settings.translationPrompt);
}


export async function chatCompletion(
  ai: AiConfig,
  messages: ChatMessage[],
  options: { maxTokens?: number; json?: boolean } = {},
): Promise<string> {
  if (!ai.enabled || !ai.baseUrl || !ai.apiKey || !ai.model) {
    throw new AppError('AI_NOT_CONFIGURED');
  }

  const payload: Record<string, unknown> = {
    model: ai.model,
    messages,
    temperature: 0.2,
    max_tokens: options.maxTokens ?? 1500,
  };
  if (ai.reasoningEffort) payload['reasoning_effort'] = ai.reasoningEffort;

  if (options.json !== false) {
    payload['response_format'] = { type: 'json_object' };
  }

  const request = async (body: Record<string, unknown>) =>
    fetch(`${ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ai.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.ai.timeoutMs),
    });

  let response: Response;

  try {
    response = await request(payload);
    if (response.status === 400 && payload['response_format']) {
      const fallback = { ...payload };
      delete fallback['response_format'];
      response = await request(fallback);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AppError('AI_TIMEOUT');
    }
    throw new AppError('AI_PROVIDER_ERROR');
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let detail = raw.trim();
    try {
      const payload = JSON.parse(raw) as {
        error?: { message?: string };
        message?: string;
      };
      detail = payload.error?.message ?? payload.message ?? detail;
    } catch {
      // Keep the raw response when it is not JSON.
    }
    const suffix = detail ? `: ${detail.slice(0, 500)}` : '';
    throw new AppError('AI_PROVIDER_ERROR', `AI provider returned ${response.status}${suffix}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;

  if (!content) throw new AppError('AI_INVALID_RESPONSE');
  return content;
}

export interface ChatStreamOptions {
  maxTokens?: number;
}

export async function* streamChatCompletion(
  ai: Pick<AiConfig, 'baseUrl' | 'apiKey' | 'model' | 'reasoningEffort'>,
  messages: ChatMessage[],
  options: ChatStreamOptions = {},
): AsyncGenerator<string> {
  if (!ai.baseUrl || !ai.apiKey || !ai.model) {
    throw new AppError('AI_NOT_CONFIGURED');
  }

  let response: Response;
  try {
    response = await fetch(`${ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ai.apiKey}`,
      },
      body: JSON.stringify({
        model: ai.model,
        messages,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 2000,
        stream: true,
        ...(ai.reasoningEffort ? { reasoning_effort: ai.reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(config.ai.timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AppError('AI_TIMEOUT');
    }
    throw new AppError('AI_PROVIDER_ERROR');
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let detail = raw.trim();
    try {
      const payload = JSON.parse(raw) as {
        error?: { message?: string };
        message?: string;
      };
      detail = payload.error?.message ?? payload.message ?? detail;
    } catch {
      // Keep the raw response when it is not JSON.
    }
    const suffix = detail ? `: ${detail.slice(0, 500)}` : '';
    throw new AppError('AI_PROVIDER_ERROR', `AI provider returned ${response.status}${suffix}`);
  }

  if (!response.body) throw new AppError('AI_INVALID_RESPONSE');

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (content) yield content;
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dataFromLine = (line: string): string | null => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return null;
    return trimmed.slice(5).trim();
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');

      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        const data = dataFromLine(line);
        if (!data) continue;
        if (data === '[DONE]') return;
        try {
          const payload = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = payload.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) yield delta;
        } catch {
          // Ignore malformed provider chunks.
        }
      }
    }

    const data = dataFromLine(buffer);
    if (data && data !== '[DONE]') {
      try {
        const payload = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = payload.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) yield delta;
      } catch {
        // Ignore malformed trailing data.
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AppError('AI_TIMEOUT');
    }
    throw new AppError('AI_PROVIDER_ERROR');
  } finally {
    reader.releaseLock();
  }
}

export async function testAiConnection(id?: string): Promise<{
  id: string;
  label: string;
  model: string;
  latencyMs: number;
}> {
  const ai = id ? await getLlmConfigById(id) : (await getLlmConfigs())[0];
  if (!ai || !ai.enabled) throw new AppError('AI_NOT_CONFIGURED');

  const started = Date.now();
  await chatCompletion(
    ai,
    [
      { role: 'system', content: 'Reply with exactly: OK' },
      { role: 'user', content: 'ping' },
    ],
    { maxTokens: 8, json: false },
  );

  return {
    id: ai.id,
    label: ai.label,
    model: ai.model ?? '',
    latencyMs: Date.now() - started,
  };
}
