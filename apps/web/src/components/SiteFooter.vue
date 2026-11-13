<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <footer class="border-t border-white/5 py-10">
    <div
      class="mx-auto flex w-full flex-col gap-2 px-4 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 2xl:px-12"
    >
      <p>{{ t('app.name') }} · {{ t('footer.note') }}</p>
      <p>{{ new Date().getFullYear() }} {{ t('footer.source') }}</p>
    </div>
  </footer>
</template>
