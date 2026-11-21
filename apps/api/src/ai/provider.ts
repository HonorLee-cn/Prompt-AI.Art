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
  maxTokens: number;
  temperature: number;
  reversePrompt: string | null;
  translationPrompt: string | null;
}


export interface AiChatDebug {
  config: { id: string; label: string; baseUrl: string | null; model: string | null };
  request: {
    json: boolean;
    maxTokens: number;
    temperature: number;
    reasoningEffort: string | null;
    messageCount: number;
  };
  response: {
    status: number;
    finishReason: string | null;
    contentType: string;
    contentLength: number;
    reasoningLength: number;
    completionTokens: number | null;
    totalTokens: number | null;
    rawPreview: string;
  };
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
    maxTokens: config.maxTokens,
    temperature: config.temperature,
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


function isArkEndpoint(baseUrl: string | null): boolean {
  return Boolean(baseUrl && /(^|\.)volces\.com(?::|\/|$)|(^|\.)volcengineapi\.com/i.test(baseUrl));
}

function applyReasoningOptions(
  payload: Record<string, unknown>,
  ai: Pick<AiConfig, 'baseUrl' | 'reasoningEffort'>,
): void {
  if (!ai.reasoningEffort) return;
  if (ai.reasoningEffort === 'disabled') {
    // Ark exposes an explicit thinking switch; OpenAI-compatible proxies may ignore it.
    if (isArkEndpoint(ai.baseUrl)) payload['thinking'] = { type: 'disabled' };
    return;
  }
  payload['reasoning_effort'] = ai.reasoningEffort;
}

function reasoningPayload(ai: Pick<AiConfig, 'baseUrl' | 'reasoningEffort'>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  applyReasoningOptions(payload, ai);
  return payload;
}

export async function chatCompletion(
  ai: AiConfig,
  messages: ChatMessage[],
  options: { maxTokens?: number; json?: boolean; onDebug?: (debug: AiChatDebug) => void } = {},
): Promise<string> {
  if (!ai.enabled || !ai.baseUrl || !ai.apiKey || !ai.model) {
    throw new AppError('AI_NOT_CONFIGURED');
  }

  const payload: Record<string, unknown> = {
    model: ai.model,
    messages,
    temperature: ai.temperature,
    max_tokens: options.maxTokens ?? ai.maxTokens,
  };
  applyReasoningOptions(payload, ai);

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

  const requestDebug = {
    json: options.json !== false,
    maxTokens: options.maxTokens ?? ai.maxTokens,
    temperature: ai.temperature,
    reasoningEffort: ai.reasoningEffort,
    messageCount: messages.length,
  };
  const configDebug = { id: ai.id, label: ai.label, baseUrl: ai.baseUrl, model: ai.model };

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
    options.onDebug?.({
      config: configDebug,
      request: requestDebug,
      response: {
        status: response.status,
        finishReason: null,
        contentType: 'error',
        contentLength: detail.length,
        reasoningLength: 0,
        completionTokens: null,
        totalTokens: null,
        rawPreview: raw.slice(0, 4000),
      },
    });
    const suffix = detail ? `: ${detail.slice(0, 500)}` : '';
    throw new AppError('AI_PROVIDER_ERROR', `AI provider returned ${response.status}${suffix}`);
  }

  const raw = await response.text();
  let data: {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
        reasoning_content?: string;
        reasoning?: string;
      };
    }>;
    usage?: { completion_tokens?: number; total_tokens?: number };
  };

  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    options.onDebug?.({
      config: configDebug,
      request: requestDebug,
      response: {
        status: response.status,
        finishReason: null,
        contentType: 'invalid-json',
        contentLength: raw.length,
        reasoningLength: 0,
        completionTokens: null,
        totalTokens: null,
        rawPreview: raw.slice(0, 4000),
      },
    });
    throw new AppError('AI_INVALID_RESPONSE', 'AI provider returned invalid JSON.');
  }

  const choice = data.choices?.[0];
  const rawContent = choice?.message?.content;
  const content = typeof rawContent === 'string' ? rawContent : '';
  const reasoning = choice?.message?.reasoning_content ?? choice?.message?.reasoning ?? '';

  options.onDebug?.({
    config: configDebug,
    request: requestDebug,
    response: {
      status: response.status,
      finishReason: choice?.finish_reason ?? null,
      contentType: Array.isArray(rawContent) ? 'array' : typeof rawContent,
      contentLength: content.length,
      reasoningLength: typeof reasoning === 'string' ? reasoning.length : 0,
      completionTokens: data.usage?.completion_tokens ?? null,
      totalTokens: data.usage?.total_tokens ?? null,
      rawPreview: raw.slice(0, 4000),
    },
  });

  if (!content) {
    throw new AppError(
      'AI_INVALID_RESPONSE',
      `AI returned empty content (finish_reason=${choice?.finish_reason ?? 'unknown'}, completion_tokens=${data.usage?.completion_tokens ?? 0}).`,
    );
  }
  return content;
}

export interface ChatStreamOptions {
  maxTokens?: number;
}

export interface ChatStreamChunk {
  type: 'thinking' | 'content';
  text: string;
}

const STREAM_IDLE_TIMEOUT_MS = Math.max(config.ai.timeoutMs, 5 * 60_000);

function createIdleAbort(timeoutMs: number): {
  controller: AbortController;
  arm: () => void;
  clear: () => void;
  timedOut: () => boolean;
} {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let didTimeout = false;

  const arm = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);
  };
  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  arm();
  return { controller, arm, clear, timedOut: () => didTimeout };
}

interface StreamDelta {
  content?: string;
  reasoning_content?: string;
  reasoning?: string;
  thinking?: string;
}

function streamChunks(delta: StreamDelta | undefined): ChatStreamChunk[] {
  if (!delta) return [];
  const chunks: ChatStreamChunk[] = [];
  for (const value of [delta.reasoning_content, delta.reasoning, delta.thinking]) {
    if (typeof value === 'string' && value.length > 0) {
      chunks.push({ type: 'thinking', text: value });
    }
  }
  if (typeof delta.content === 'string' && delta.content.length > 0) {
    chunks.push({ type: 'content', text: delta.content });
  }
  return chunks;
}

export async function* streamChatCompletion(
  ai: Pick<
    AiConfig,
    'baseUrl' | 'apiKey' | 'model' | 'reasoningEffort' | 'maxTokens' | 'temperature'
  >,
  messages: ChatMessage[],
  options: ChatStreamOptions = {},
): AsyncGenerator<ChatStreamChunk> {
  if (!ai.baseUrl || !ai.apiKey || !ai.model) {
    throw new AppError('AI_NOT_CONFIGURED');
  }

  const idle = createIdleAbort(STREAM_IDLE_TIMEOUT_MS);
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
        temperature: ai.temperature,
        max_tokens: options.maxTokens ?? ai.maxTokens,
        stream: true,
        ...reasoningPayload(ai),
      }),
      signal: idle.controller.signal,
    });
  } catch {
    idle.clear();
    if (idle.timedOut()) throw new AppError('AI_TIMEOUT');
    throw new AppError('AI_PROVIDER_ERROR');
  }

  if (!response.ok) {
    idle.clear();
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

  if (!response.body) {
    idle.clear();
    throw new AppError('AI_INVALID_RESPONSE');
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      };
      const message = payload.choices?.[0]?.message;
      for (const chunk of streamChunks(message)) yield chunk;
    } finally {
      idle.clear();
    }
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

  const emit = (data: string): ChatStreamChunk[] => {
    try {
      const payload = JSON.parse(data) as {
        choices?: Array<{ delta?: StreamDelta; message?: StreamDelta }>;
      };
      const choice = payload.choices?.[0];
      return streamChunks(choice?.delta ?? choice?.message);
    } catch {
      return [];
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      idle.arm();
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
        for (const chunk of emit(data)) yield chunk;
      }
    }

    const data = dataFromLine(buffer);
    if (data && data !== '[DONE]') {
      for (const chunk of emit(data)) yield chunk;
    }
  } catch {
    if (idle.timedOut()) throw new AppError('AI_TIMEOUT');
    throw new AppError('AI_PROVIDER_ERROR');
  } finally {
    idle.clear();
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
