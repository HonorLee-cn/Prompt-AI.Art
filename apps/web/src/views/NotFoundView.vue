<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { localePath } from '../router';

const { t } = useI18n();
</script>

<template>
  <section
    class="mx-auto flex min-h-[50vh] max-w-2xl flex-col items-center justify-center px-6 text-center"
  >
    <p class="text-xs uppercase tracking-[0.3em] text-neutral-600">404</p>
    <h1 class="mt-4 text-3xl font-semibold text-neutral-200">{{ t('notFound.title') }}</h1>
    <p class="mt-3 text-sm text-neutral-500">{{ t('notFound.body') }}</p>
    <RouterLink
      :to="localePath('/')"
      class="mt-8 rounded-full bg-sky-500 px-5 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400"
    >
      {{ t('notFound.home') }}
    </RouterLink>
  </section>
</template>
