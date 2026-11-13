<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import { localePath, switchLocalePath } from '../router';

const { t, locale } = useI18n();
const route = useRoute();

const links = [
  { index: '01', label: t('landing.gallery'), to: localePath('/gallery') },
  { index: '02', label: t('landing.reverse'), to: localePath('/me/reverse') },
  { index: '03', label: t('landing.chrome'), to: localePath('/chrome-extension') },
  { index: '04', label: t('landing.comfyui'), to: localePath('/comfyui') },
];

function toggleLanguage(): void {
  const next = locale.value === 'en' ? 'zh-CN' : 'en';
  void route;
  window.location.assign(switchLocalePath(route.path, next));
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col overflow-hidden">
    <div class="pointer-events-none absolute inset-0">
      <HeroArtBackground />
      <div class="absolute inset-0 bg-gradient-to-b from-neutral-950/30 via-transparent to-neutral-950/80" />
    </div>

    <div class="relative z-10 flex min-h-screen flex-col px-6 py-8 sm:px-10 lg:px-16">
      <header class="flex items-start justify-between gap-4">
        <div>
          <p class="text-xs uppercase tracking-[0.3em] text-sky-300/80">PROMPT-AI.ART</p>
          <h1 class="mt-4 text-3xl font-semibold tracking-[0.08em] text-neutral-100 sm:text-4xl">
            {{ t('landing.title') }}
          </h1>
          <p class="mt-3 max-w-xl text-sm leading-7 text-neutral-400">
            {{ t('landing.subtitle') }}
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-sky-400/50 hover:text-white"
          @click="toggleLanguage"
        >
          {{ locale === 'en' ? '中文' : 'EN' }}
        </button>
      </header>

      <div class="mt-auto pt-16">
        <p class="mb-4 text-[11px] uppercase tracking-[0.24em] text-neutral-500">
          {{ t('landing.enter') }}
        </p>
        <nav class="grid gap-3 sm:grid-cols-2">
          <RouterLink
            v-for="link in links"
            :key="link.index"
            :to="link.to"
            class="group flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-5 py-5 backdrop-blur-sm transition hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
          >
            <span class="flex items-baseline gap-4">
              <span class="font-mono text-[10px] text-sky-300/60">{{ link.index }}</span>
              <span class="text-base text-neutral-200 transition group-hover:text-white">
                {{ link.label }}
              </span>
            </span>
            <span class="text-neutral-600 transition group-hover:translate-x-1 group-hover:text-sky-300">
              →
            </span>
          </RouterLink>
        </nav>
      </div>

      <footer class="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-neutral-600">
        <span>PROMPT-AI.ART</span>
        <span>{{ new Date().getFullYear() }}</span>
      </footer>
    </div>
  </div>
</template>
