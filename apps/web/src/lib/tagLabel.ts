export interface TagNamePair {
  nameZh: string;
  nameEn?: string | null;
}

export function isEnglishLocale(locale: string): boolean {
  return locale.toLowerCase().startsWith('en');
}

export function localizedTagName(tag: TagNamePair, locale: string): string {
  if (isEnglishLocale(locale)) return tag.nameEn?.trim() || tag.nameZh;
  return tag.nameZh;
}

export function tagSearchText(tag: TagNamePair): string {
  return `${tag.nameZh} ${tag.nameEn ?? ''}`.trim().toLowerCase();
}
