<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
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

const downloadLabel = computed(() =>
  props.kind === 'chrome' ? t('modulePage.downloadChrome') : t('modulePage.downloadComfy'),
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
    <div class="pointer-events-none absolute inset-0 -z-10">
      <HeroArtBackground />
      <div
        class="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(2,6,23,0.2)_0%,rgba(2,6,23,0.75)_72%,#05070d_100%)]"
      />
    </div>

    <div class="relative z-10 mx-auto w-full max-w-3xl px-6 pt-14 text-center">
      <p class="text-[10px] uppercase tracking-[0.35em] text-sky-300/70">PROMPT-AI.ART</p>
      <h1 class="mt-4 text-3xl font-semibold tracking-tight text-neutral-100 sm:text-4xl">
        {{ title }}
      </h1>

      <p v-if="loading" class="mt-6 h-16 animate-pulse rounded-xl bg-white/[0.04]" />
      <p v-else class="mt-6 whitespace-pre-wrap text-sm leading-7 text-neutral-400">
        {{ description }}
      </p>

      <div
        v-if="!loading && (page?.downloadUrl || page?.githubUrl)"
        class="mt-10 flex flex-wrap items-center justify-center gap-3"
      >
        <a
          v-if="page?.downloadUrl"
          :href="page.downloadUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="group relative flex min-w-[11rem] flex-col items-start overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 text-left backdrop-blur-sm transition hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
        >
          <span class="font-mono text-[10px] tracking-[0.18em] text-sky-300/60">DL</span>
          <span class="mt-3 block text-base font-medium text-neutral-100 transition group-hover:text-white">
            {{ downloadLabel }}
          </span>
          <span class="mt-1 text-[10px] text-neutral-600 group-hover:text-sky-300/70">↗</span>
        </a>
        <a
          v-if="page?.githubUrl"
          :href="page.githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="group relative flex min-w-[11rem] flex-col items-start overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 text-left backdrop-blur-sm transition hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
        >
          <span class="font-mono text-[10px] tracking-[0.18em] text-sky-300/60">GH</span>
          <span class="mt-3 block text-base font-medium text-neutral-100 transition group-hover:text-white">
            {{ t('modulePage.github') }}
          </span>
          <span class="mt-1 text-[10px] text-neutral-600 group-hover:text-sky-300/70">↗</span>
        </a>
      </div>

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
        class="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        @click.self="closePreview"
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