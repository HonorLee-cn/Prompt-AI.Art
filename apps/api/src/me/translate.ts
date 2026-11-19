import { chatCompletion, getAiConfig, type ChatMessage } from '../ai/provider';
import type { TranslationScope } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import {
  getTranslationRuntimeConfig,
  type TranslationApiRuntime,
} from '../translation/config';
import { translateWithVolcengine } from '../translation/volcengine';

export interface TranslateInput {
  text: string;
  from: 'zh' | 'en' | 'auto';
  to: 'zh' | 'en';
  kind?: TranslationScope;
}

const API_TIMEOUT_MS = 15_000;

function googleTarget(to: 'zh' | 'en'): string {
  return to === 'zh' ? 'zh-CN' : 'en';
}

function microsoftTarget(to: 'zh' | 'en'): string {
  return to === 'zh' ? 'zh-Hans' : 'en';
}

function sourceCode(from: 'zh' | 'en'): string {
  return from === 'zh' ? 'zh' : 'en';
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

async function translateWithGoogle(api: TranslationApiRuntime, input: TranslateInput): Promise<string> {
  const url = new URL('https://translation.googleapis.com/language/translate/v2');
  url.searchParams.set('key', api.apiKey);

  const body: Record<string, unknown> = {
    q: input.text,
    target: googleTarget(input.to),
    format: 'text',
  };
  if (input.from !== 'auto') body['source'] = sourceCode(input.from);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new AppError('TRANSLATION_FAILED', `Google Translate returned ${response.status}.`);
  }

  const payload = (await response.json()) as {
    data?: { translations?: Array<{ translatedText?: string }> };
  };
  const translated = payload.data?.translations?.[0]?.translatedText;
  if (!translated) throw new AppError('TRANSLATION_FAILED', 'Google Translate returned no text.');
  return decodeHtmlEntities(translated).trim();
}

async function translateWithMicrosoft(
  api: TranslationApiRuntime,
  input: TranslateInput,
): Promise<string> {
  const url = new URL('https://api.cognitive.microsofttranslator.com/translate');
  url.searchParams.set('api-version', '3.0');
  url.searchParams.set('to', microsoftTarget(input.to));
  if (input.from !== 'auto') url.searchParams.set('from', sourceCode(input.from));

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Ocp-Apim-Subscription-Key': api.apiKey,
      ...(api.region ? { 'Ocp-Apim-Subscription-Region': api.region } : {}),
    },
    body: JSON.stringify([{ Text: input.text }]),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new AppError(
      'TRANSLATION_FAILED',
      `Microsoft Translator returned ${response.status}.`,
    );
  }

  const payload = (await response.json()) as Array<{
    translations?: Array<{ text?: string }>;
  }>;
  const translated = payload[0]?.translations?.[0]?.text;
  if (!translated) {
    throw new AppError('TRANSLATION_FAILED', 'Microsoft Translator returned no text.');
  }
  return translated.trim();
}

function translationInstruction(input: TranslateInput): string {
  const target = input.to === 'zh' ? 'Simplified Chinese' : 'English';
  const source =
    input.from === 'auto'
      ? 'the source language'
      : input.from === 'zh'
        ? 'Simplified Chinese'
        : 'English';
  return (
    'You are a translation engine. Translate the user text from ' +
    `${source} to ${target}. Preserve line breaks and prompt keywords. ` +
    'Return only the translated text, without quotes or explanations.'
  );
}

export interface LlmTranslationPreview {
  mode: 'api' | 'api_llm' | 'llm';
  baseUrl: string;
  model: string;
  targetLanguage: '中文' | 'English';
  systemPrompt: string;
  messages: ChatMessage[];
  requestBody: Record<string, unknown>;
}

async function buildConfiguredLlmMessages(input: TranslateInput): Promise<{
  ai: Awaited<ReturnType<typeof getAiConfig>>;
  messages: ChatMessage[];
  targetLanguage: '中文' | 'English';
  systemPrompt: string;
}> {
  const ai = await getAiConfig();
  if (!ai.enabled) throw new AppError('TRANSLATION_UNAVAILABLE');

  const targetLanguage = input.to === 'zh' ? '中文' : 'English';
  const systemPrompt = ai.translationPrompt?.trim() || translationInstruction(input);
  const systemContent = `【目标语言】${targetLanguage}\n\n${systemPrompt}`;
  const messages: ChatMessage[] = [
    { role: 'system', content: systemContent },
    { role: 'user', content: input.text },
  ];

  return { ai, messages, targetLanguage, systemPrompt };
}

async function translateWithConfiguredLlm(input: TranslateInput): Promise<string> {
  const { ai, messages } = await buildConfiguredLlmMessages(input);
  return (await chatCompletion(ai, messages, { maxTokens: 2000, json: false })).trim();
}

export async function previewLlmTranslation(input: TranslateInput): Promise<LlmTranslationPreview> {
  const runtime = await getTranslationRuntimeConfig();
  const { ai, messages, targetLanguage, systemPrompt } = await buildConfiguredLlmMessages(input);

  return {
    mode: runtime.mode,
    baseUrl: ai.baseUrl ?? '',
    model: ai.model ?? '',
    targetLanguage,
    systemPrompt,
    messages,
    requestBody: {
      model: ai.model,
      messages,
      temperature: 0.2,
      max_tokens: 2000,
    },
  };
}

async function translateWithEnvironment(input: TranslateInput): Promise<string> {
  const { baseUrl, apiKey, model } = config.translate;
  if (!baseUrl) throw new AppError('TRANSLATION_UNAVAILABLE');

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: translationInstruction(input) },
        { role: 'user', content: input.text },
      ],
    }),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });

  if (!response.ok) throw new AppError('TRANSLATION_FAILED');

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const translated = payload.choices?.[0]?.message?.content?.trim();
  if (!translated) throw new AppError('TRANSLATION_FAILED');
  return translated;
}

async function translateWithLlm(input: TranslateInput): Promise<string> {
  try {
    return await translateWithConfiguredLlm(input);
  } catch (error) {
    if (error instanceof AppError && error.code === 'TRANSLATION_UNAVAILABLE') {
      return translateWithEnvironment(input);
    }
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'configured LLM translation failed; trying legacy translator',
    );
    return translateWithEnvironment(input);
  }
}

async function translateWithApi(api: TranslationApiRuntime, input: TranslateInput): Promise<string> {
  if (api.provider === 'google') return translateWithGoogle(api, input);
  if (api.provider === 'volcengine') {
    return translateWithVolcengine(api, input.text, input.from, input.to);
  }
  return translateWithMicrosoft(api, input);
}

function translationScopeLabel(scope: TranslationScope): string {
  return scope === 'title' ? '标题' : '提示词';
}

export async function translateText(input: TranslateInput): Promise<string> {
  const runtime = await getTranslationRuntimeConfig();
  const scope = input.kind ?? 'prompt';

  if (runtime.mode !== 'llm') {
    const candidates = runtime.apis.filter((api) => api.scopes.includes(scope));
    if (!candidates.length) {
      if (runtime.mode === 'api') {
        throw new AppError(
          'TRANSLATION_UNAVAILABLE',
          runtime.apis.length
            ? `没有用于${translationScopeLabel(scope)}翻译的已启用 API，请在后台“翻译配置”中调整用途。`
            : '未启用翻译 API，请在后台“翻译配置”中添加并启用。',
        );
      }
      return translateWithLlm(input);
    }

    let lastError: unknown = null;
    let attempted = 0;
    for (const api of candidates) {
      if (input.text.length > api.maxChars) {
        logger.info(
          { apiId: api.id, provider: api.provider, maxChars: api.maxChars, length: input.text.length, scope },
          'translation API skipped: text exceeds max length',
        );
        continue;
      }
      attempted += 1;
      try {
        return await translateWithApi(api, input);
      } catch (error) {
        lastError = error;
        logger.warn(
          {
            provider: api.provider,
            apiId: api.id,
            scope,
            error: error instanceof Error ? error.message : String(error),
          },
          'translation API failed; trying next',
        );
      }
    }

    if (runtime.mode === 'api') {
      if (attempted === 0) {
        throw new AppError(
          'TRANSLATION_FAILED',
          `待翻译文本超过所有可用于${translationScopeLabel(scope)}翻译的 API 长度上限。`,
        );
      }
      throw lastError instanceof AppError
        ? lastError
        : new AppError('TRANSLATION_FAILED');
    }
  }

  return translateWithLlm(input);
}
