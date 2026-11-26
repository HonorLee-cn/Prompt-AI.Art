<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
import { renderMarkdown } from '../lib/markdown';
import { localePath } from '../router';
import type { PublicModulePage } from '../types';

const props = defineProps<{ kind: 'chrome' | 'comfyui' }>();
const { t, locale } = useI18n();

const loading = ref(true);
const page = ref<PublicModulePage | null>(null);
const lightboxUrl = ref<string | null>(null);

const title = computed(() =>
  props.kind === 'chrome' ? t('comingSoon.chromeTitle') : t('comingSoon.comfyuiTitle'),
);

const description = computed(() => {
  const raw = page.value;
  if (!raw) {
    return props.kind === 'chrome' ? t('comingSoon.chromeDesc') : t('comingSoon.comfyuiDesc');
  }
  const localized =
    locale.value === 'en'
      ? raw.descriptionEn || raw.descriptionZh
      : raw.descriptionZh || raw.descriptionEn;
  if (localized) return localized;
  return props.kind === 'chrome' ? t('comingSoon.chromeDesc') : t('comingSoon.comfyuiDesc');
});

const renderedDescription = computed(() => renderMarkdown(description.value));

const downloadLabel = computed(() =>
  props.kind === 'chrome' ? t('modulePage.downloadChrome') : t('modulePage.downloadComfy'),
);

const downloadHint = computed(() =>
  props.kind === 'chrome' ? t('modulePage.downloadChromeHint') : t('modulePage.downloadComfyHint'),
);

usePageHead(() => ({
  title: title.value,
  description: description.value,
}));

async function load(): Promise<void> {
  loading.value = true;
  try {
    const response = await api.getModulePage(props.kind);
    page.value = response.page;
  } catch {
    page.value = null;
  } finally {
    loading.value = false;
  }
}

function openPreview(url: string): void {
  lightboxUrl.value = url;
}

function closePreview(): void {
  lightboxUrl.value = null;
}

onMounted(() => void load());
watch(() => props.kind, () => void load());
</script>

<template>
  <div class="relative min-h-[70vh] overflow-hidden pb-20">
    <div class="pointer-events-none absolute inset-x-0 top-0 z-0 h-[500px] overflow-hidden">
      <HeroArtBackground />
    </div>

    <div class="relative z-10 mx-auto w-full max-w-3xl px-6 pt-14 text-center">
      <p class="text-[10px] uppercase tracking-[0.35em] text-sky-300/70">PROMPT-AI.ART</p>
      <h1 class="mt-4 text-3xl font-semibold tracking-tight text-neutral-100 sm:text-4xl">
        {{ title }}
      </h1>

      <p v-if="loading" class="mt-6 h-16 animate-pulse rounded-xl bg-white/[0.04]" />

      <div
        v-else-if="page?.downloadUrl || page?.githubUrl"
        class="mt-8 grid gap-3 sm:grid-cols-2"
      >
        <a
          v-if="page?.downloadUrl"
          :href="page.downloadUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="group flex min-h-[5.5rem] items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-left backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
        >
          <span
            class="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-neutral-950/70"
          >
            <svg
              v-if="props.kind === 'chrome'"
              viewBox="0 0 24 24"
              class="h-6 w-6"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" fill="#fff" />
              <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.7 5.4A10 10 0 0 1 12 2Z" fill="#ea4335" />
              <path d="M2 12a10 10 0 0 0 5 8.66l4.33-7.5A5 5 0 0 1 7 12H2Z" fill="#34a853" />
              <path d="M20.66 7A10 10 0 0 1 12 22l4.33-7.5A5 5 0 0 0 20.66 7Z" fill="#fbbc05" />
              <circle cx="12" cy="12" r="4" fill="#1a73e8" />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="h-6 w-6 text-sky-300"
              aria-hidden="true"
            >
              <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" />
              <path d="M4 7.5 12 12l8-4.5M12 12v9" />
              <path d="M8.5 5.5 16.5 10" />
            </svg>
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em] text-sky-300/60">
              <span>{{ props.kind === 'chrome' ? 'CRX' : 'ZIP' }}</span>
              <span
                v-if="page.version"
                class="rounded-md border border-sky-400/20 bg-sky-400/10 px-1.5 py-0.5 tracking-normal text-sky-200"
              >
                {{ page.version }}
              </span>
            </span>
            <span class="mt-1 block truncate text-base font-medium text-neutral-100 transition group-hover:text-white">
              {{ downloadLabel }}
            </span>
            <span class="mt-0.5 block text-[11px] text-neutral-500">{{ downloadHint }}</span>
          </span>
          <span class="text-neutral-600 transition group-hover:text-sky-300/80" aria-hidden="true">↗</span>
        </a>

        <a
          v-if="page?.githubUrl"
          :href="page.githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="group flex min-h-[5.5rem] items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-left backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
        >
          <span
            class="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-neutral-950/70 text-neutral-200"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" class="h-6 w-6" aria-hidden="true">
              <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.42c.58.1.79-.25.79-.56v-2.17c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.04 1.78 2.72 1.27 3.38.97.1-.75.4-1.27.73-1.56-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.3 1.19-3.11-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.84 1.19 3.11 0 4.45-2.72 5.44-5.31 5.72.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
            </svg>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block font-mono text-[10px] tracking-[0.18em] text-neutral-500">GH</span>
            <span class="mt-1 block truncate text-base font-medium text-neutral-100 transition group-hover:text-white">
              {{ t('modulePage.github') }}
            </span>
            <span class="mt-0.5 block text-[11px] text-neutral-500">{{ t('modulePage.githubHint') }}</span>
          </span>
          <span class="text-neutral-600 transition group-hover:text-sky-300/80" aria-hidden="true">↗</span>
        </a>
      </div>

      <!-- eslint-disable vue/no-v-html -- sanitized by renderMarkdown() -->
      <div
        v-if="!loading"
        class="markdown-body mt-7 text-left text-sm leading-7 text-neutral-400"
        v-html="renderedDescription"
      />
      <!-- eslint-enable vue/no-v-html -->

      <div v-if="!loading && page?.previewImages?.length" class="mt-12 text-left">
        <p class="text-center text-xs uppercase tracking-[0.22em] text-neutral-500">
          {{ t('modulePage.previews') }}
        </p>
        <ul class="mt-6 space-y-4">
          <li v-for="(src, index) in page.previewImages" :key="`${src}-${index}`">
            <button
              type="button"
              class="group w-full overflow-hidden rounded-2xl border border-white/10 bg-black/20 transition hover:border-sky-400/35"
              @click="openPreview(src)"
            >
              <img
                :src="src"
                :alt="`${title} ${index + 1}`"
                class="w-full object-contain transition duration-300 group-hover:brightness-110"
                loading="lazy"
              />
            </button>
          </li>
        </ul>
      </div>

      <RouterLink
        :to="localePath('/gallery')"
        class="mt-12 inline-flex rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 transition hover:border-sky-400/40 hover:text-white"
      >
        {{ t('comingSoon.back') }}
      </RouterLink>
    </div>

    <Teleport to="body">
      <div
        v-if="lightboxUrl"
        v-backdrop-close="closePreview"
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          class="absolute right-4 top-4 rounded-full border border-white/15 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
          @click="closePreview"
        >
          {{ t('modulePage.closePreview') }}
        </button>
        <img :src="lightboxUrl" alt="" class="max-h-[90vh] max-w-full rounded-lg object-contain shadow-2xl" />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.markdown-body :deep(> :first-child) {
  margin-top: 0;
}

.markdown-body :deep(> :last-child) {
  margin-bottom: 0;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4) {
  color: rgb(229 229 229);
  font-weight: 600;
  line-height: 1.35;
  margin: 1.5rem 0 0.65rem;
}

.markdown-body :deep(h1) {
  font-size: 1.35rem;
}

.markdown-body :deep(h2) {
  font-size: 1.15rem;
}

.markdown-body :deep(h3),
.markdown-body :deep(h4) {
  font-size: 1rem;
}

.markdown-body :deep(p) {
  margin: 0.7rem 0;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 0.7rem 0;
  padding-left: 1.35rem;
}

.markdown-body :deep(ul) {
  list-style: disc;
}

.markdown-body :deep(ol) {
  list-style: decimal;
}

.markdown-body :deep(li) {
  margin: 0.3rem 0;
}

.markdown-body :deep(li > ul),
.markdown-body :deep(li > ol) {
  margin: 0.3rem 0;
}

.markdown-body :deep(a) {
  color: rgb(125 211 252);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.markdown-body :deep(a:hover) {
  color: rgb(186 230 253);
}

.markdown-body :deep(strong) {
  color: rgb(229 229 229);
  font-weight: 600;
}

.markdown-body :deep(em) {
  color: rgb(212 212 212);
}

.markdown-body :deep(blockquote) {
  margin: 0.9rem 0;
  border-left: 2px solid rgba(56, 189, 248, 0.45);
  padding-left: 0.9rem;
  color: rgb(163 163 163);
}

.markdown-body :deep(code) {
  border-radius: 0.3rem;
  background: rgba(255, 255, 255, 0.08);
  padding: 0.12rem 0.35rem;
  color: rgb(224 242 254);
  font-size: 0.85em;
}

.markdown-body :deep(pre) {
  margin: 0.9rem 0;
  overflow-x: auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 0.75rem;
  background: rgba(0, 0, 0, 0.3);
  padding: 0.85rem 1rem;
}

.markdown-body :deep(pre code) {
  background: transparent;
  padding: 0;
  color: rgb(212 212 212);
}

.markdown-body :deep(hr) {
  margin: 1.4rem 0;
  border-color: rgba(255, 255, 255, 0.1);
}

.markdown-body :deep(img) {
  margin: 0.9rem 0;
  max-width: 100%;
  border-radius: 0.75rem;
}

.markdown-body :deep(table) {
  margin: 0.9rem 0;
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid rgba(255, 255, 255, 0.1);
  padding: 0.45rem 0.6rem;
  text-align: left;
}

.markdown-body :deep(th) {
  background: rgba(255, 255, 255, 0.04);
  color: rgb(229 229 229);
}
</style>
