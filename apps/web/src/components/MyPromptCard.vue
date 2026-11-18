<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { localePath } from '../router';
import { localizedTagName } from '../lib/tagLabel';
import { localizedPromptTitle } from '../lib/promptText';
import type { Prompt } from '../types';

const props = defineProps<{ prompt: Prompt; selected: boolean }>();
const emit = defineEmits<{
  toggle: [];
  delete: [];
  publish: [];
  unpublish: [];
}>();
const { t, locale } = useI18n();

const image = computed(
  () =>
    props.prompt.media[0]?.variants['m'] ??
    props.prompt.media[0]?.variants['s'] ??
    props.prompt.media[0]?.url,
);
const title = computed(
  () =>
    localizedPromptTitle(props.prompt, locale.value) ||
    props.prompt.promptZh ||
    props.prompt.promptEn ||
    t('detail.noPrompt'),
);
const status = computed(() => {
  if (props.prompt.review?.blockedAt) {
    return { label: t('me.statusBlocked'), tone: 'bg-rose-500/15 text-rose-200' };
  }
  if (props.prompt.review?.status === 'pending') {
    return { label: t('me.statusPending'), tone: 'bg-amber-500/15 text-amber-200' };
  }
  if (props.prompt.isPublic) {
    return { label: t('me.statusPublic'), tone: 'bg-emerald-500/15 text-emerald-200' };
  }
  if (props.prompt.review?.status === 'approved') {
    return { label: t('me.statusHidden'), tone: 'bg-sky-500/15 text-sky-200' };
  }
  return { label: t('me.statusPrivate'), tone: 'bg-black/60 text-neutral-300 backdrop-blur' };
});
const canPublish = computed(
  () =>
    !props.prompt.review?.blockedAt &&
    !props.prompt.isPublic &&
    props.prompt.review?.status !== 'pending',
);
const canWithdraw = computed(
  () =>
    !props.prompt.review?.blockedAt &&
    (props.prompt.review?.status === 'pending' || props.prompt.isPublic),
);
</script>

<template>
  <article class="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
    <div class="relative">
      <img
        v-if="image"
        :src="image"
        :alt="title"
        loading="lazy"
        class="aspect-[4/3] w-full object-cover"
      />
      <div
        v-else
        class="flex aspect-[4/3] items-center justify-center bg-white/[0.03] px-4 text-center text-sm text-neutral-500"
      >
        {{ title }}
      </div>

      <label
        class="absolute left-3 top-3 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/60"
      >
        <input
          type="checkbox"
          class="accent-sky-400"
          :checked="selected"
          @change="emit('toggle')"
        />
      </label>

      <span
        class="absolute right-3 top-3 rounded-full px-2 py-0.5 text-[11px]"
        :class="status.tone"
      >
        {{ status.label }}
      </span>
    </div>

    <div class="space-y-3 p-4">
      <div>
        <h3 class="truncate text-sm font-medium text-neutral-200">{{ title }}</h3>
        <p class="mt-1 text-xs text-neutral-500">
          {{ prompt.favoritesCount }} ♥ · {{ prompt.media.length }} {{ t('me.mediaLabel') }}
        </p>
      </div>

      <div v-if="prompt.tags.length" class="flex flex-wrap gap-1.5">
        <span
          v-for="tag in prompt.tags.slice(0, 4)"
          :key="tag.id"
          class="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-neutral-400"
        >
          #{{ localizedTagName(tag, locale) }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-xs">
        <RouterLink
          :to="localePath(`/me/prompts/${prompt.id}/edit`)"
          class="rounded-full border border-white/10 px-3 py-1 text-neutral-300 hover:border-sky-400/40 hover:text-white"
        >
          {{ t('me.edit') }}
        </RouterLink>
        <button
          v-if="canPublish"
          type="button"
          class="rounded-full border border-emerald-400/20 px-3 py-1 text-emerald-200 hover:bg-emerald-500/10"
          @click="emit('publish')"
        >
          {{ t('me.publish') }}
        </button>
        <button
          v-if="canWithdraw"
          type="button"
          class="rounded-full border border-amber-400/20 px-3 py-1 text-amber-200 hover:bg-amber-500/10"
          @click="emit('unpublish')"
        >
          {{ t('me.unpublish') }}
        </button>
        <button
          type="button"
          class="ml-auto text-rose-300/80 hover:text-rose-200"
          @click="emit('delete')"
        >
          {{ t('me.delete') }}
        </button>
      </div>
    </div>
  </article>
</template>
