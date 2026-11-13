import { getSiteSettings } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';

export interface TranslateInput {
  text: string;
  from: 'zh' | 'en' | 'auto';
  to: 'zh' | 'en';
}

export async function translateText(input: TranslateInput): Promise<string> {
  const { baseUrl, apiKey, model } = config.translate;

  if (!baseUrl) {
    throw new AppError('TRANSLATION_UNAVAILABLE');
  }

  const target = input.to === 'zh' ? 'Simplified Chinese' : 'English';
  const source =
    input.from === 'auto'
      ? 'the source language'
      : input.from === 'zh'
        ? 'Simplified Chinese'
        : 'English';

  const settings = await getSiteSettings();
  const instruction =
    'You are a translation engine. Translate the user text from ' +
    `${source} to ${target}. Preserve line breaks and prompt keywords. ` +
    'Return only the translated text, without quotes or explanations.';
  const systemContent = settings.translationPrompt
    ? `${settings.translationPrompt}\n\n${instruction}`
    : instruction;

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
        { role: 'system', content: systemContent },
        { role: 'user', content: input.text },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new AppError('TRANSLATION_FAILED');
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const translated = payload.choices?.[0]?.message?.content?.trim();

  if (!translated) throw new AppError('TRANSLATION_FAILED');
  return translated;
}
