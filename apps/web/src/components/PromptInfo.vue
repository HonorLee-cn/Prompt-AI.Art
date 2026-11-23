<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { localePath } from '../router';
import { localizedTagName } from '../lib/tagLabel';
import { NEGATIVE_PROMPT_ENABLED } from '../lib/features';
import { localizedPromptNegative, localizedPromptTitle } from '../lib/promptText';
import { useToastStore } from '../stores/toast';
import type { Prompt } from '../types';

const props = defineProps<{ prompt: Prompt; showOpenLink?: boolean; modal?: boolean }>();
const emit = defineEmits<{
  favorite: [];
  report: [];
  share: [];
}>();
const { t, locale } = useI18n();
const toast = useToastStore();

const activeLanguage = ref<'zh' | 'en'>('zh');

const languages = computed(() => {
  const result: Array<'zh' | 'en'> = [];
  if (props.prompt.promptZh) result.push('zh');
  if (props.prompt.promptEn) result.push('en');
  return result;
});

const activeText = computed(() =>
  activeLanguage.value === 'zh' ? props.prompt.promptZh : props.prompt.promptEn,
);
const activeTitle = computed(() => localizedPromptTitle(props.prompt, locale.value));
const activeNegative = computed(() =>
  localizedPromptNegative(props.prompt, activeLanguage.value),
);

const authorName = computed(() => props.prompt.author.nickname || props.prompt.author.username);

const authorProfilePath = computed(() =>
  props.prompt.author.id ? localePath(`/u/${props.prompt.author.username}`) : null,
);

const authorWebsite = computed(() => {
  const raw = props.prompt.author.website?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
});

const authorWebsiteLabel = computed(() => {
  if (!authorWebsite.value) return '';
  try {
    return new URL(authorWebsite.value).hostname.replace(/^www\./, '');
  } catch {
    return authorWebsite.value;
  }
});

const sourceLink = computed(() => {
  const raw = props.prompt.sourceUrl?.trim();
  let url: URL | null = null;
  if (raw) {
    try {
      url = new URL(raw);
    } catch {
      url = null;
    }
  }
  if (!url && props.prompt.sourceSite?.trim()) {
    try {
      url = new URL(`https://${props.prompt.sourceSite.trim()}`);
    } catch {
      url = null;
    }
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null;
  const host = url.hostname.replace(/^www\./, '');
  return host ? { href: url.toString(), host } : null;
});

const published = computed(() => {
  const value = props.prompt.publishedAt ?? props.prompt.createdAt;
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
});

watch(
  () => props.prompt.id,
  () => {
    if (locale.value === 'en' && props.prompt.promptEn) activeLanguage.value = 'en';
    else if (props.prompt.promptZh) activeLanguage.value = 'zh';
    else if (props.prompt.promptEn) activeLanguage.value = 'en';
  },
  { immediate: true },
);

async function copyText(value: string | null | undefined): Promise<void> {
  if (!value) return;

  try {
    await navigator.clipboard.writeText(value);
    toast.push(t('detail.copied'));
  } catch {
    toast.push(t('detail.copied'));
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-col" :class="modal ? 'h-full' : ''">
    <header class="shrink-0 space-y-3">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h1 class="text-xl font-semibold text-neutral-100">
            {{ activeTitle || prompt.promptZh || prompt.promptEn || t('detail.noPrompt') }}
          </h1>
          <p class="mt-1 text-xs text-neutral-500">
            {{ t('detail.author') }}
            <RouterLink
              v-if="authorProfilePath"
              :to="authorProfilePath"
              class="font-medium text-neutral-300 underline-offset-2 transition hover:text-sky-300 hover:underline"
            >
              {{ authorName }}
            </RouterLink>
            <span v-else class="font-medium text-neutral-300">{{ authorName }}</span>
            · {{ published }}
          </p>
        </div>
        <button
          type="button"
          class="group flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:border-rose-400/40 hover:text-rose-300"
          :class="prompt.favorited ? 'border-rose-400/30 bg-rose-500/10 text-rose-400' : ''"
          :aria-label="prompt.favorited ? t('detail.favorited') : t('detail.favorite')"
          :title="prompt.favorited ? t('detail.favorited') : t('detail.favorite')"
          @click="emit('favorite')"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-4 w-4 transition-transform group-hover:scale-110"
            :fill="prompt.favorited ? 'currentColor' : 'none'"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path
              d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
            />
          </svg>
        </button>
      </div>

      <div
        v-if="authorWebsite || sourceLink"
        class="flex flex-wrap items-center gap-x-4 gap-y-2"
      >
        <a
          v-if="authorWebsite"
          :href="authorWebsite"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex max-w-full items-center gap-1.5 text-xs text-sky-300/80 transition hover:text-sky-200"
          :title="t('detail.website')"
          :aria-label="`${t('detail.website')}: ${authorWebsiteLabel}`"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
          </svg>
          <span class="truncate">{{ authorWebsiteLabel }}</span>
          <span class="text-[10px] text-neutral-600">↗</span>
        </a>

        <a
          v-if="sourceLink"
          :href="sourceLink.href"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex max-w-full items-center gap-1.5 text-xs text-sky-300/80 transition hover:text-sky-200"
          :title="`${t('detail.source')}: ${sourceLink.href}`"
          :aria-label="`${t('detail.source')}: ${sourceLink.host}`"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" />
            <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
          </svg>
          <span class="truncate">{{ sourceLink.host }}</span>
          <span class="text-[10px] text-neutral-600">↗</span>
        </a>
      </div>

      <div v-if="prompt.tags.length > 0" class="flex flex-wrap gap-2">
        <RouterLink
          v-for="tag in prompt.tags"
          :key="tag.id"
          :to="localePath(`/tags/${tag.slug}`)"
          class="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-neutral-300 transition hover:border-sky-400/40 hover:text-white"
        >
          #{{ localizedTagName(tag, locale) }}
        </RouterLink>
      </div>
    </header>

    <div
      v-if="languages.length > 0"
      class="mt-4 flex shrink-0 items-center justify-between gap-3"
    >
      <div class="flex items-center gap-1 rounded-full border border-white/10 bg-black/20 p-1">
        <button
          v-if="prompt.promptZh"
          type="button"
          class="rounded-full px-3 py-1 text-xs transition"
          :class="
            activeLanguage === 'zh'
              ? 'bg-sky-400/20 text-sky-100'
              : 'text-neutral-500 hover:text-neutral-300'
          "
          @click="activeLanguage = 'zh'"
        >
          {{ t('detail.langZh') }}
        </button>
        <button
          v-if="prompt.promptEn"
          type="button"
          class="rounded-full px-3 py-1 text-xs transition"
          :class="
            activeLanguage === 'en'
              ? 'bg-sky-400/20 text-sky-100'
              : 'text-neutral-500 hover:text-neutral-300'
          "
          @click="activeLanguage = 'en'"
        >
          {{ t('detail.langEn') }}
        </button>
      </div>

      <button
        v-if="activeText"
        type="button"
        class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-sky-300 transition hover:border-sky-400/40 hover:text-sky-200"
        @click="copyText(activeText)"
      >
        {{ t('detail.copy') }}
      </button>
    </div>

    <div
      class="mt-4 space-y-5"
      :class="
        modal
          ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 [contain:paint] [scrollbar-gutter:stable]'
          : ''
      "
    >
      <section v-if="activeText" class="space-y-2">
        <h2 class="text-xs uppercase tracking-[0.2em] text-neutral-500">
          {{ activeLanguage === 'zh' ? t('detail.promptZh') : t('detail.promptEn') }}
        </h2>
        <p class="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-200">
          {{ activeText }}
        </p>
      </section>

      <section v-if="NEGATIVE_PROMPT_ENABLED && activeNegative" class="space-y-2">
        <h2 class="text-xs uppercase tracking-[0.2em] text-neutral-500">
          {{ t('detail.negative') }}
        </h2>
        <p class="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-400">
          {{ activeNegative }}
        </p>
      </section>
    </div>

    <footer
      class="flex shrink-0 flex-wrap items-center gap-3 border-t border-white/5 pt-4 text-xs text-neutral-500"
      :class="modal ? 'mt-0' : 'mt-5'"
    >
      <span>♥ {{ prompt.favoritesCount }}</span>
      <span>{{ t('detail.views') }} {{ prompt.viewsCount }}</span>
      <button type="button" class="hover:text-neutral-300" @click="emit('share')">
        {{ t('detail.share') }}
      </button>
      <button type="button" class="hover:text-rose-300" @click="emit('report')">
        {{ t('detail.report') }}
      </button>
      <RouterLink
        v-if="showOpenLink"
        :to="localePath(`/p/${prompt.slug}`)"
        class="ml-auto text-sky-300 hover:text-sky-200"
      >
        {{ t('detail.openPage') }}
      </RouterLink>
    </footer>
  </div>
</template>
