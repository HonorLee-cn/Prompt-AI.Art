import {
  chatCompletion,
  getLlmConfigs,
  streamChatCompletion,
  type AiConfig,
  type ChatMessage,
  type ChatStreamChunk,
} from '../ai/provider';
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

export type TranslationStage = 'prepare' | 'api' | 'llm' | 'done';

export type TranslationStreamEvent =
  | { type: 'status'; stage: TranslationStage; message: string }
  | { type: 'thinking'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'result'; text: string; thinking?: string };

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
  ai: AiConfig;
  messages: ChatMessage[];
  targetLanguage: '中文' | 'English';
  systemPrompt: string;
}> {
  const [ai] = await getLlmConfigs('translate');
  if (!ai) throw new AppError('TRANSLATION_UNAVAILABLE');

  const targetLanguage = input.to === 'zh' ? '中文' : 'English';
  const systemPrompt = ai.translationPrompt?.trim() || translationInstruction(input);
  const systemContent =
    `【目标语言】${targetLanguage}\n\n${systemPrompt}\n\n` +
    `【输出要求】最终译文必须使用${targetLanguage}；若上方规则与目标语言冲突，以目标语言为准。`;
  const messages: ChatMessage[] = [
    { role: 'system', content: systemContent },
    { role: 'user', content: input.text },
  ];

  return { ai, messages, targetLanguage, systemPrompt };
}

async function translateWithConfiguredLlm(input: TranslateInput): Promise<string> {
  const { ai, messages } = await buildConfiguredLlmMessages(input);
  return (await chatCompletion(ai, messages, { json: false })).trim();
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
      temperature: ai.temperature,
      max_tokens: ai.maxTokens,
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

function providerLabel(provider: TranslationApiRuntime['provider']): string {
  if (provider === 'google') return 'Google Translate';
  if (provider === 'microsoft') return 'Microsoft Translator';
  return '火山引擎文本翻译';
}

async function* streamWithConfiguredLlm(input: TranslateInput): AsyncGenerator<ChatStreamChunk> {
  const { ai, messages } = await buildConfiguredLlmMessages(input);
  yield* streamChatCompletion(ai, messages);
}

async function* streamWithEnvironment(input: TranslateInput): AsyncGenerator<ChatStreamChunk> {
  const { baseUrl, apiKey, model } = config.translate;
  if (!baseUrl) throw new AppError('TRANSLATION_UNAVAILABLE');

  yield* streamChatCompletion({
    baseUrl,
    apiKey,
    model,
    reasoningEffort: null,
    maxTokens: 2000,
    temperature: 0,
  }, [
    { role: 'system', content: translationInstruction(input) },
    { role: 'user', content: input.text },
  ]);
}

async function* streamWithLlm(input: TranslateInput): AsyncGenerator<ChatStreamChunk> {
  let started = false;
  let lastError: unknown = null;

  try {
    for await (const chunk of streamWithConfiguredLlm(input)) {
      if (chunk.type === 'content') started = true;
      yield chunk;
    }
    if (!started) throw new AppError('AI_INVALID_RESPONSE');
    return;
  } catch (error) {
    lastError = error;
    if (started) throw error;
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'configured LLM stream failed; trying legacy translator',
    );
  }

  try {
    yield* streamWithEnvironment(input);
  } catch (error) {
    throw lastError ?? error;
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


export async function* translateTextStream(
  input: TranslateInput,
): AsyncGenerator<TranslationStreamEvent> {
  const runtime = await getTranslationRuntimeConfig();
  const scope = input.kind ?? 'prompt';
  const scopeLabel = translationScopeLabel(scope);

  yield { type: 'status', stage: 'prepare', message: `正在准备${scopeLabel}翻译…` };

  if (runtime.mode !== 'llm') {
    const candidates = runtime.apis.filter((api) => api.scopes.includes(scope));

    if (!candidates.length && runtime.mode === 'api') {
      throw new AppError(
        'TRANSLATION_UNAVAILABLE',
        runtime.apis.length
          ? `没有用于${scopeLabel}翻译的已启用 API，请在后台“翻译配置”中调整用途。`
          : '未启用翻译 API，请在后台“翻译配置”中添加并启用。',
      );
    }

    let lastError: unknown = null;
    let attempted = 0;

    for (const api of candidates) {
      if (input.text.length > api.maxChars) {
        yield {
          type: 'status',
          stage: 'api',
          message: `${providerLabel(api.provider)} 已跳过：文本超过 ${api.maxChars} 字符上限。`,
        };
        continue;
      }

      attempted += 1;
      yield {
        type: 'status',
        stage: 'api',
        message: `正在调用 ${providerLabel(api.provider)}…`,
      };

      try {
        const text = await translateWithApi(api, input);
        yield { type: 'result', text };
        return;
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
        yield {
          type: 'status',
          stage: 'api',
          message: `${providerLabel(api.provider)} 调用失败，尝试下一个翻译方式…`,
        };
      }
    }

    if (runtime.mode === 'api') {
      if (attempted === 0) {
        throw new AppError(
          'TRANSLATION_FAILED',
          `待翻译文本超过所有可用于${scopeLabel}翻译的 API 长度上限。`,
        );
      }
      throw lastError instanceof AppError
        ? lastError
        : new AppError('TRANSLATION_FAILED');
    }

    yield { type: 'status', stage: 'llm', message: 'API 未返回结果，切换到 LLM 翻译…' };
  }

  yield { type: 'status', stage: 'llm', message: '正在调用 LLM 进行流式翻译…' };

  let output = '';
  let thinking = '';
  for await (const chunk of streamWithLlm(input)) {
    if (chunk.type === 'thinking') {
      thinking += chunk.text;
      yield { type: 'thinking', text: chunk.text };
      continue;
    }
    output += chunk.text;
    yield { type: 'delta', text: chunk.text };
  }

  const text = output.trim();
  if (!text) {
    throw new AppError('TRANSLATION_FAILED', 'LLM 没有返回翻译结果。');
  }

  yield { type: 'result', text, thinking: thinking || undefined };
  yield { type: 'status', stage: 'done', message: '翻译完成。' };
}
