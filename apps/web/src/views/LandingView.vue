<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import { localePath, switchLocalePath } from '../router';

const { t, locale } = useI18n();
const route = useRoute();

const links = [
  {
    index: '01',
    label: t('landing.gallery'),
    caption: 'Curated Library',
    to: localePath('/gallery'),
  },
  {
    index: '02',
    label: t('landing.reverse'),
    caption: 'Image To Prompt',
    to: localePath('/me/reverse'),
  },
  {
    index: '03',
    label: t('landing.share'),
    caption: 'Curated Links',
    to: localePath('/share'),
  },
  {
    index: '04',
    label: t('landing.chrome'),
    caption: 'Web Collector',
    to: localePath('/chrome-extension'),
    stagger: true,
  },
  {
    index: '05',
    label: t('landing.comfyui'),
    caption: 'Node Plugin',
    to: localePath('/comfyui'),
  },
];

function toggleLanguage(): void {
  const next = locale.value === 'en' ? 'zh-CN' : 'en';
  // Persist before the full reload so the root redirect does not bounce
  // an /en -> / switch straight back to /en.
  localStorage.setItem('promptai.locale', next);
  window.location.assign(switchLocalePath(route.path, next));
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col overflow-hidden">
    <div class="pointer-events-none absolute inset-0">
      <HeroArtBackground />
      <div class="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(2,6,23,0.12)_0%,rgba(2,6,23,0.72)_78%,#05070d_100%)]" />
    </div>

    <div
      class="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:radial-gradient(circle,rgba(148,163,184,0.5)_1px,transparent_1px)] [background-size:26px_26px] [mask-image:radial-gradient(ellipse_at_center,black_0%,transparent_68%)]"
      aria-hidden="true"
    />

    <div class="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
      <div class="h-[34rem] w-[34rem] rounded-full border border-sky-300/[0.08] sm:h-[44rem] sm:w-[44rem]" />
      <div class="absolute left-1/2 top-1/2 h-[24rem] w-[24rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-300/[0.08] sm:h-[32rem] sm:w-[32rem]" />
      <div class="absolute left-1/2 top-1/2 h-px w-[72vw] max-w-[64rem] -translate-x-1/2 bg-gradient-to-r from-transparent via-sky-300/20 to-transparent" />
    </div>

    <header class="relative z-20 flex items-center justify-between px-6 py-6 sm:px-10 lg:px-16">
      <div class="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-neutral-500">
        <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,.8)]" />
        SYSTEM ONLINE
      </div>
      <button
        type="button"
        class="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-neutral-400 transition hover:border-sky-400/40 hover:text-white"
        @click="toggleLanguage"
      >
        {{ locale === 'en' ? '中文' : 'EN' }}
      </button>
    </header>

    <main class="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
      <p class="text-[10px] uppercase tracking-[0.42em] text-sky-300/70">AI PROMPT SYSTEM</p>

      <h1
        class="mt-7 text-5xl font-semibold leading-none tracking-[-0.05em] text-neutral-100 sm:text-7xl lg:text-8xl"
      >
        PROMPT<span class="mx-1.5 text-sky-400 sm:mx-3">/</span>AI<span class="text-neutral-500">.ART</span>
      </h1>

      <p class="mt-6 max-w-xl text-sm leading-7 text-neutral-400">
        {{ t('landing.title') }}<br class="sm:hidden" />
        <span class="text-neutral-600"> · </span>{{ t('landing.subtitle') }}
      </p>

      <nav class="mt-14 grid w-full max-w-5xl grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-6">
        <RouterLink
          v-for="link in links"
          :key="link.index"
          :to="link.to"
          class="group relative flex min-h-32 flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left backdrop-blur-sm transition hover:border-sky-400/40 hover:bg-sky-400/[0.06]"
          :class="[
            'md:col-span-2',
            link.stagger ? 'md:col-start-2' : '',
          ]"
        >
          <span class="relative z-10 flex items-center justify-between">
            <span class="font-mono text-[10px] tracking-[0.18em] text-sky-300/60">{{ link.index }}</span>
            <span class="text-sm text-neutral-600 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-sky-300">↗</span>
          </span>

          <span class="relative z-10 mt-6 block">
            <span class="mb-2.5 block h-px w-8 bg-sky-300/30 transition-all duration-300 group-hover:w-14 group-hover:bg-sky-300/70" />
            <span class="block text-lg font-medium leading-snug tracking-[0.1em] text-neutral-100 transition group-hover:text-white">
              {{ link.label }}
            </span>
            <span class="mt-2 block font-mono text-[9px] tracking-[0.26em] text-neutral-600 transition group-hover:text-sky-300/60">
              {{ link.caption }}
            </span>
          </span>

          <span class="pointer-events-none absolute -bottom-7 -right-1 text-7xl font-semibold tracking-tighter text-white/[0.025]">
            {{ link.index }}
          </span>
        </RouterLink>
      </nav>
    </main>

    <footer class="relative z-10 flex items-center justify-between px-6 pb-5 text-[10px] uppercase tracking-[0.2em] text-neutral-700 sm:px-10 lg:px-16">
      <span>PROMPT-AI.ART</span>
      <span>EST. 2026</span>
    </footer>
  </div>
</template>
