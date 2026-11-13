<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { localePath } from '../router';
import { useToastStore } from '../stores/toast';
import type { Prompt } from '../types';

const props = defineProps<{ prompt: Prompt; showOpenLink?: boolean }>();
const emit = defineEmits<{
  favorite: [];
  report: [];
  share: [];
}>();
const { t, locale } = useI18n();
const toast = useToastStore();

const published = computed(() => {
  const value = props.prompt.publishedAt ?? props.prompt.createdAt;
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
});

async function copyText(value: string | null | undefined): Promise<void> {
  if (!value) return;

  try {
    await navigator.clipboard.writeText(value);
    toast.push(t('detail.copied'));
  } catch {
    toast.push(t('detail.copied'));
  }
}
</script>

<template>
  <div class="flex h-full flex-col gap-5">
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0">
        <h1 class="text-xl font-semibold text-neutral-100">
          {{ prompt.title || prompt.promptZh || prompt.promptEn || t('detail.noPrompt') }}
        </h1>
        <p class="mt-1 text-xs text-neutral-500">
          {{ t('detail.author') }} {{ prompt.author.nickname || prompt.author.username }} ·
          {{ published }}
        </p>
      </div>
      <button
        type="button"
        class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-sky-400/50 hover:text-white"
        @click="emit('favorite')"
      >
        {{ prompt.favorited ? t('detail.favorited') : t('detail.favorite') }}
      </button>
    </div>

    <div v-if="prompt.tags.length > 0" class="flex flex-wrap gap-2">
      <RouterLink
        v-for="tag in prompt.tags"
        :key="tag.id"
        :to="localePath(`/tags/${tag.slug}`)"
        class="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-neutral-300 transition hover:border-sky-400/40 hover:text-white"
      >
        #{{ tag.nameZh }}
      </RouterLink>
    </div>

    <section v-if="prompt.promptZh" class="space-y-2">
      <div class="flex items-center justify-between">
        <h2 class="text-xs uppercase tracking-[0.2em] text-neutral-500">
          {{ t('detail.promptZh') }}
        </h2>
        <button
          type="button"
          class="text-xs text-sky-300 hover:text-sky-200"
          @click="copyText(prompt.promptZh)"
        >
          {{ t('detail.copy') }}
        </button>
      </div>
      <p class="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-200">
        {{ prompt.promptZh }}
      </p>
    </section>

    <section v-if="prompt.promptEn" class="space-y-2">
      <div class="flex items-center justify-between">
        <h2 class="text-xs uppercase tracking-[0.2em] text-neutral-500">
          {{ t('detail.promptEn') }}
        </h2>
        <button
          type="button"
          class="text-xs text-sky-300 hover:text-sky-200"
          @click="copyText(prompt.promptEn)"
        >
          {{ t('detail.copy') }}
        </button>
      </div>
      <p class="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-200">
        {{ prompt.promptEn }}
      </p>
    </section>

    <section v-if="prompt.negativePrompt" class="space-y-2">
      <h2 class="text-xs uppercase tracking-[0.2em] text-neutral-500">
        {{ t('detail.negative') }}
      </h2>
      <p class="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-400">
        {{ prompt.negativePrompt }}
      </p>
    </section>

    <div
      class="mt-auto flex flex-wrap items-center gap-3 border-t border-white/5 pt-4 text-xs text-neutral-500"
    >
      <span>♥ {{ prompt.favoritesCount }}</span>
      <span>{{ t('detail.views') }} {{ prompt.viewsCount }}</span>
      <button type="button" class="hover:text-neutral-300" @click="emit('share')">
        {{ t('detail.share') }}
      </button>
      <button type="button" class="hover:text-rose-300" @click="emit('report')">
        {{ t('detail.report') }}
      </button>
      <RouterLink
        v-if="showOpenLink"
        :to="localePath(`/p/${prompt.slug}`)"
        class="ml-auto text-sky-300 hover:text-sky-200"
      >
        {{ t('detail.openPage') }}
      </RouterLink>
    </div>
  </div>
</template>
