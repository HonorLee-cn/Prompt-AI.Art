import { getSiteSettings } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';
import { decryptSecret } from '../lib/crypto';

export interface AiConfig {
  enabled: boolean;
  baseUrl: string | null;
  apiKey: string | null;
  model: string | null;
  reversePrompt: string | null;
  translationPrompt: string | null;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

export async function getAiConfig(): Promise<AiConfig> {
  const settings = await getSiteSettings();
  const apiKey = settings.aiApiKeyEnc ? decryptSecret(settings.aiApiKeyEnc) : null;
  const baseUrl = settings.aiBaseUrl?.replace(/\/$/, '') ?? null;
  const model = settings.aiModel;

  return {
    enabled: settings.aiProvider === 'openai-compatible' && Boolean(baseUrl && apiKey && model),
    baseUrl,
    apiKey,
    model,
    reversePrompt: settings.reversePrompt,
    translationPrompt: settings.translationPrompt,
  };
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

export async function testAiConnection(): Promise<{ model: string; latencyMs: number }> {
  const ai = await getAiConfig();
  if (!ai.enabled) throw new AppError('AI_NOT_CONFIGURED');

  const started = Date.now();
  await chatCompletion(
    ai,
    [
      { role: 'system', content: 'Reply with exactly: OK' },
      { role: 'user', content: 'ping' },
    ],
    { maxTokens: 8, json: false },
  );

  return { model: ai.model ?? '', latencyMs: Date.now() - started };
}
