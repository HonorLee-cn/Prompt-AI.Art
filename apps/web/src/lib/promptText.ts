import type { Prompt } from '../types';
import { isEnglishLocale } from './tagLabel';

type PromptTextFields = Pick<Prompt, 'title' | 'titleEn' | 'negativePrompt' | 'negativePromptEn'>;

export function localizedPromptTitle(prompt: PromptTextFields, locale: string): string {
  const zh = prompt.title?.trim() ?? '';
  const en = prompt.titleEn?.trim() ?? '';
  return isEnglishLocale(locale) ? en || zh : zh || en;
}

export function localizedPromptNegative(
  prompt: PromptTextFields,
  language: 'zh' | 'en',
): string {
  const zh = prompt.negativePrompt?.trim() ?? '';
  const en = prompt.negativePromptEn?.trim() ?? '';
  return language === 'en' ? en || zh : zh || en;
}
