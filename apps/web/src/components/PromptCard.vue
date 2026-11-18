<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Prompt } from '../types';
import { localizedPromptTitle } from '../lib/promptText';
import BlurhashCanvas from './BlurhashCanvas.vue';

const props = defineProps<{ prompt: Prompt; masonry?: boolean }>();
const emit = defineEmits<{ open: [] }>();
const { t, locale } = useI18n();

const main = computed(() => props.prompt.media[0]);
const image = computed(
  () => main.value?.variants['m'] ?? main.value?.variants['s'] ?? main.value?.url,
);
const loaded = ref(false);
const title = computed(() => localizedPromptTitle(props.prompt, locale.value));
const summary = computed(() => {
  const text = props.prompt.promptZh || props.prompt.promptEn || title.value || '';
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
});

function open(): void {
  emit('open');
}

watch(
  () => props.prompt.id,
  () => {
    loaded.value = false;
  },
);
</script>

<template>
  <article
    class="group cursor-pointer rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-400"
    role="button"
    tabindex="0"
    @click="open"
    @keydown.enter="open"
  >
    <div
      class="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition group-hover:border-sky-400/40"
    >
      <div
        v-if="main?.blurhash"
        class="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <BlurhashCanvas :hash="main.blurhash" />
      </div>
      <img
        v-if="image"
        :src="image"
        :alt="title || summary || 'AI prompt'"
        loading="lazy"
        decoding="async"
        class="relative w-full object-cover transition duration-500 group-hover:scale-[1.02]"
        :class="[masonry ? 'h-auto' : 'aspect-[4/3]', loaded ? 'opacity-100' : 'opacity-0']"
        @load="loaded = true"
      />
      <div
        v-else
        class="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-sky-500/20 via-neutral-900 to-fuchsia-500/10 p-6 text-center text-sm text-neutral-400"
      >
        {{ summary || t('detail.noPrompt') }}
      </div>

      <span
        v-if="prompt.nsfwLevel > 0"
        class="absolute left-3 top-3 rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-medium text-white"
      >
        {{ t('card.nsfw') }}
      </span>

      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent p-4 opacity-0 transition group-hover:opacity-100"
      >
        <h3 class="line-clamp-1 text-sm font-medium text-white">
          {{ title || summary || t('detail.noPrompt') }}
        </h3>
      </div>
    </div>

    <div class="mt-2 flex items-start justify-between gap-3 px-1">
      <div class="min-w-0">
        <p class="truncate text-sm text-neutral-300">
          {{ title || summary || t('detail.noPrompt') }}
        </p>
        <p class="mt-0.5 truncate text-xs text-neutral-500">
          {{ t('card.by') }} {{ prompt.author.nickname || prompt.author.username }}
        </p>
      </div>
      <span class="shrink-0 text-xs text-neutral-500">♥ {{ prompt.favoritesCount }}</span>
    </div>
  </article>
</template>
