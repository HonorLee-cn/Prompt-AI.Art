<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
import type { PublicShareLink, ShareLinkTagCount } from '../types';

const { t } = useI18n();

const links = ref<PublicShareLink[]>([]);
const tags = ref<ShareLinkTagCount[]>([]);
const selectedTag = ref('');
const loading = ref(true);
const error = ref('');
const failedFavicons = ref<Record<string, boolean>>({});

const countLabel = computed(() => t('share.count', { count: links.value.length }));

usePageHead(() => ({
  title: t('share.title'),
  description: t('share.subtitle'),
}));

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const response = await api.shareLinks(selectedTag.value || undefined);
    links.value = response.links;
    tags.value = response.tags;
  } catch {
    error.value = t('share.error');
  } finally {
    loading.value = false;
  }
}

function toggleTag(name: string): void {
  selectedTag.value = selectedTag.value === name ? '' : name;
}

function markFaviconFailed(id: string): void {
  failedFavicons.value = { ...failedFavicons.value, [id]: true };
}

function faviconVisible(link: PublicShareLink): boolean {
  return Boolean(link.faviconUrl) && !failedFavicons.value[link.id];
}

function fallbackLetter(link: PublicShareLink): string {
  const text = link.title.trim() || hostOf(link.url);
  return text.slice(0, 1).toUpperCase() || '?';
}

function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./i, '');
  } catch {
    return raw;
  }
}

onMounted(() => void load());
watch(selectedTag, () => void load());
</script>

<template>
  <section class="relative min-h-[80vh] overflow-hidden pb-20">
    <div class="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.09),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(168,85,247,0.08),transparent_50%)]" />

    <div class="mx-auto w-full max-w-5xl px-4 pt-14 sm:px-6">
      <header class="text-center">
        <p class="text-[10px] uppercase tracking-[0.35em] text-sky-300/70">PROMPT-AI.ART</p>
        <h1 class="mt-4 text-3xl font-semibold tracking-tight text-neutral-100 sm:text-4xl">
          {{ t('share.title') }}
        </h1>
        <p class="mx-auto mt-3 max-w-xl text-sm leading-6 text-neutral-500">
          {{ t('share.subtitle') }}
        </p>
        <p v-if="!loading && !error" class="mt-2 text-xs text-neutral-600">
          {{ countLabel }}
        </p>
      </header>

      <div v-if="tags.length > 0" class="mt-8 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="rounded-full border px-3 py-1.5 text-xs transition"
          :class="
            !selectedTag
              ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
              : 'border-white/10 text-neutral-500 hover:border-white/20 hover:text-neutral-300'
          "
          @click="selectedTag = ''"
        >
          {{ t('share.all') }}
        </button>
        <button
          v-for="tag in tags"
          :key="tag.name"
          type="button"
          class="rounded-full border px-3 py-1.5 text-xs transition"
          :class="
            selectedTag === tag.name
              ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
              : 'border-white/10 text-neutral-500 hover:border-white/20 hover:text-neutral-300'
          "
          @click="toggleTag(tag.name)"
        >
          {{ tag.name }}
          <span class="ml-1 text-[10px] opacity-60">{{ tag.count }}</span>
        </button>
      </div>

      <div v-if="loading" class="mt-10 grid gap-4 sm:grid-cols-2">
        <div
          v-for="index in 4"
          :key="index"
          class="h-40 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
        />
      </div>

      <p v-else-if="error" class="mt-12 text-center text-sm text-rose-300">{{ error }}</p>

      <div v-else-if="links.length === 0" class="mt-12 rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-14 text-center">
        <p class="text-base text-neutral-300">{{ t('share.empty') }}</p>
        <p class="mt-2 text-sm text-neutral-600">{{ t('share.emptyHint') }}</p>
      </div>

      <div v-else class="mt-8 grid gap-4 sm:grid-cols-2">
        <a
          v-for="link in links"
          :key="link.id"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          class="group flex min-h-40 flex-col rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:-translate-y-0.5 hover:border-sky-400/35 hover:bg-sky-400/[0.04]"
        >
          <div class="flex items-start gap-3">
            <span
              class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-neutral-950/70 text-sm font-semibold text-sky-200"
            >
              <img
                v-if="faviconVisible(link)"
                :src="link.faviconUrl ?? undefined"
                alt=""
                class="h-7 w-7 object-contain"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="markFaviconFailed(link.id)"
              />
              <span v-else>{{ fallbackLetter(link) }}</span>
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 items-center gap-1.5">
                <h2 class="truncate text-base font-medium text-neutral-100 transition group-hover:text-white">
                  {{ link.title }}
                </h2>
                <span
                  v-if="link.recommended"
                  class="shrink-0 text-amber-300"
                  title="推荐"
                  aria-label="推荐"
                >
                  <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
                    <path d="M5 3.75A1.75 1.75 0 0 1 6.75 2h9.5A1.75 1.75 0 0 1 18 3.75v16.5l-6.5-3.25L5 20.25V3.75Z" />
                  </svg>
                </span>
              </div>
            </div>
            <span class="text-neutral-600 transition group-hover:text-sky-300" aria-hidden="true">↗</span>
          </div>

          <p
            v-if="link.description"
            class="mt-4 line-clamp-3 whitespace-pre-line text-sm leading-6 text-neutral-500"
          >
            {{ link.description }}
          </p>

          <div v-if="link.tags.length > 0" class="mt-auto flex flex-wrap gap-1.5 pt-4">
            <span
              v-for="tag in link.tags"
              :key="tag"
              class="rounded-full bg-white/[0.04] px-2 py-0.5 text-[10px] text-neutral-500"
            >
              #{{ tag }}
            </span>
          </div>
        </a>
      </div>
    </div>
  </section>
</template>
