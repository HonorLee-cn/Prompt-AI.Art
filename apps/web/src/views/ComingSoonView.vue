<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { localePath } from '../router';

const props = defineProps<{ kind: 'chrome' | 'comfyui' }>();
const { t } = useI18n();

const title = computed(() =>
  props.kind === 'chrome' ? t('comingSoon.chromeTitle') : t('comingSoon.comfyuiTitle'),
);
const description = computed(() =>
  props.kind === 'chrome' ? t('comingSoon.chromeDesc') : t('comingSoon.comfyuiDesc'),
);
</script>

<template>
  <section class="mx-auto flex min-h-[65vh] w-full max-w-3xl flex-col items-center justify-center px-6 py-20 text-center">
    <p class="text-xs uppercase tracking-[0.3em] text-sky-300/70">PROMPT-AI.ART</p>
    <h1 class="mt-4 text-3xl font-semibold text-neutral-100">{{ title }}</h1>
    <p class="mt-4 max-w-xl text-sm leading-7 text-neutral-400">{{ description }}</p>
    <RouterLink
      :to="localePath('/gallery')"
      class="mt-8 rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 transition hover:border-sky-400/40 hover:text-white"
    >
      {{ t('comingSoon.back') }}
    </RouterLink>
  </section>
</template>
