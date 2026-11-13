import { watchEffect } from 'vue';

interface PageHead {
  title: string;
  description?: string;
  image?: string;
  type?: 'website' | 'article';
  canonical?: string;
}

function upsertMeta(attribute: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);

  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.append(element);
  }

  element.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  if (!element) {
    element = document.createElement('link');
    element.rel = 'canonical';
    document.head.append(element);
  }

  element.href = href;
}

export function usePageHead(getHead: () => PageHead): void {
  watchEffect(() => {
    const head = getHead();
    document.title = head.title;

    if (head.description) {
      upsertMeta('name', 'description', head.description);
      upsertMeta('property', 'og:description', head.description);
    }

    upsertMeta('property', 'og:title', head.title);
    upsertMeta('property', 'og:type', head.type ?? 'website');
    upsertMeta('name', 'twitter:card', head.image ? 'summary_large_image' : 'summary');

    if (head.image) {
      const image = new URL(head.image, window.location.origin).toString();
      upsertMeta('property', 'og:image', image);
      upsertMeta('name', 'twitter:image', image);
    }

    upsertCanonical(head.canonical ?? window.location.href);
  });
}
