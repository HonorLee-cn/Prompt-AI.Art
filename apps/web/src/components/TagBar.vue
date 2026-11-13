<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { Tag } from '../types';

defineProps<{ tags: Tag[]; selected: string[] }>();
const emit = defineEmits<{ toggle: [slug: string]; clear: [] }>();
const { t, locale } = useI18n();

function label(tag: Tag): string {
  return locale.value === 'en' ? tag.nameEn || tag.nameZh : tag.nameZh;
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{ t('home.tags') }}</span>

    <button
      v-for="tag in tags"
      :key="tag.slug"
      type="button"
      class="rounded-full border px-3 py-1 text-xs transition"
      :class="
        selected.includes(tag.slug)
          ? 'border-sky-400/60 bg-sky-400/15 text-sky-200'
          : 'border-white/10 bg-white/[0.02] text-neutral-400 hover:border-white/25 hover:text-neutral-200'
      "
      @click="emit('toggle', tag.slug)"
    >
      {{ label(tag) }}
      <span class="ml-1 text-[10px] text-neutral-500">{{ tag.usageCount }}</span>
    </button>

    <button
      v-if="selected.length > 0"
      type="button"
      class="text-xs text-neutral-500 underline-offset-4 hover:text-neutral-300 hover:underline"
      @click="emit('clear')"
    >
      {{ t('home.clear') }}
    </button>
  </div>
</template>
