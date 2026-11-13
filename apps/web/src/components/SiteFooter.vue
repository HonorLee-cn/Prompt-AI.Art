<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <footer class="border-t border-white/5 py-10">
    <div
      class="mx-auto flex w-full max-w-7xl flex-col gap-2 px-6 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between"
    >
      <p>{{ t('app.name') }} · {{ t('footer.note') }}</p>
      <p>{{ new Date().getFullYear() }} {{ t('footer.source') }}</p>
    </div>
  </footer>
</template>
