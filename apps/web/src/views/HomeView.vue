<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

interface Health {
  name: string;
  version: string;
  env: string;
  uptime: number;
}

const { t, locale } = useI18n();

const health = ref<Health | null>(null);
const status = ref<'loading' | 'ok' | 'error'>('loading');

onMounted(async () => {
  try {
    const response = await fetch('/healthz');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    health.value = (await response.json()) as Health;
    status.value = 'ok';
  } catch {
    status.value = 'error';
  }
});

function toggleLocale(): void {
  const next = locale.value === 'zh-CN' ? 'en' : 'zh-CN';
  locale.value = next;
  localStorage.setItem('promptai.locale', next);
  document.documentElement.lang = next;
}
</script>

<template>
  <div class="relative min-h-screen overflow-hidden">
    <div
      class="pointer-events-none absolute -top-40 left-1/2 h-[32rem] w-[32rem] -translate-x-1/2 rounded-full bg-sky-500/20 blur-3xl"
    />
    <div
      class="pointer-events-none absolute -bottom-52 right-0 h-[28rem] w-[28rem] rounded-full bg-fuchsia-500/10 blur-3xl"
    />

    <header class="relative mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
      <span class="text-sm font-semibold tracking-[0.24em] text-sky-300">PROMPT-AI.ART</span>
      <button
        type="button"
        class="rounded-full border border-white/15 px-4 py-1.5 text-sm text-neutral-200 transition hover:border-sky-400/60 hover:text-white"
        @click="toggleLocale"
      >
        {{ t('actions.switchLanguage') }}
      </button>
    </header>

    <main class="relative mx-auto flex w-full max-w-6xl flex-col gap-14 px-6 pb-20 pt-10">
      <section class="max-w-3xl">
        <p class="mb-4 text-xs uppercase tracking-[0.3em] text-neutral-500">
          {{ t('actions.stage') }}
        </p>
        <h1
          class="bg-gradient-to-br from-white via-sky-100 to-sky-400 bg-clip-text text-5xl font-semibold leading-tight text-transparent sm:text-6xl"
        >
          {{ t('app.name') }}
        </h1>
        <p class="mt-5 text-xl text-neutral-200">{{ t('app.tagline') }}</p>
        <p class="mt-3 max-w-2xl text-sm leading-7 text-neutral-400">
          {{ t('app.description') }}
        </p>

        <div class="mt-8 flex flex-wrap items-center gap-3">
          <span
            class="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm"
            :class="{
              'border-emerald-400/30 bg-emerald-400/10 text-emerald-300': status === 'ok',
              'border-rose-400/30 bg-rose-400/10 text-rose-300': status === 'error',
              'border-white/10 bg-white/5 text-neutral-400': status === 'loading',
            }"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="{
                'bg-emerald-300': status === 'ok',
                'bg-rose-300': status === 'error',
                'bg-neutral-500': status === 'loading',
              }"
            />
            {{
              status === 'ok'
                ? t('health.ok')
                : status === 'error'
                  ? t('health.error')
                  : t('health.loading')
            }}
          </span>
          <span v-if="health" class="text-xs text-neutral-500">
            {{ t('health.version') }} {{ health.version }} · {{ t('health.env') }} {{ health.env }}
          </span>
        </div>
      </section>

      <section class="grid gap-4 sm:grid-cols-3">
        <article
          v-for="card in ['web', 'ext', 'comfy'] as const"
          :key="card"
          class="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur transition hover:border-sky-400/40 hover:bg-white/[0.05]"
        >
          <h2 class="text-base font-medium text-neutral-100">
            {{ t(`features.${card}.title`) }}
          </h2>
          <p class="mt-2 text-sm leading-6 text-neutral-400">
            {{ t(`features.${card}.body`) }}
          </p>
        </article>
      </section>
    </main>
  </div>
</template>
