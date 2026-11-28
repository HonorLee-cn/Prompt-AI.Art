<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import GitHubIcon from './GitHubIcon.vue';

const { t } = useI18n();
const githubUrl = 'https://github.com/HonorLee-cn/Prompt-AI.Art';
</script>

<template>
  <footer class="border-t border-white/5 py-10">
    <div
      class="mx-auto grid w-full gap-4 px-4 text-xs text-neutral-500 sm:grid-cols-3 sm:items-center sm:px-6 lg:px-8 2xl:px-12"
    >
      <p class="text-center sm:text-left">{{ t('app.name') }} · {{ t('footer.note') }}</p>

      <div class="flex justify-center">
        <a
          :href="githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:border-sky-400/50 hover:bg-sky-400/10 hover:text-sky-300"
          aria-label="GitHub"
          title="GitHub"
        >
          <GitHubIcon class="h-4 w-4" />
        </a>
      </div>

      <p class="text-center sm:text-right">{{ new Date().getFullYear() }} {{ t('footer.source') }}</p>
    </div>
  </footer>
</template>
