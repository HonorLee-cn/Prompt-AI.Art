<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Prompt } from '../types';
import { localizedPromptTitle } from '../lib/promptText';
import { useI18n } from 'vue-i18n';
import BlurhashCanvas from './BlurhashCanvas.vue';

const props = defineProps<{
  prompt: Prompt;
  variant?: 'm' | 'l' | 'orig';
  lightbox?: boolean;
}>();

const { locale } = useI18n();
const media = computed(() => props.prompt.media[0]);
const title = computed(() => localizedPromptTitle(props.prompt, locale.value));
const loaded = ref(false);
const src = computed(() => {
  const item = media.value;
  if (!item) return undefined;
  const variant = props.variant ?? 'l';
  return item.variants[variant] ?? item.variants['m'] ?? item.variants['s'] ?? item.url;
});

watch(
  () => props.prompt.id,
  () => {
    loaded.value = false;
  },
);
</script>

<template>
  <div
    class="relative flex h-full min-h-[16rem] items-center justify-center overflow-hidden rounded-2xl bg-black/60"
  >
    <div v-if="media?.blurhash" class="absolute inset-0" aria-hidden="true">
      <BlurhashCanvas :hash="media.blurhash" />
    </div>
    <img
      v-if="src"
      :src="src"
      :alt="title || prompt.promptZh || prompt.promptEn || 'AI prompt'"
      class="relative w-full rounded-2xl object-contain transition duration-300"
      :class="[
        loaded ? 'opacity-100' : 'opacity-0',
        lightbox ? 'max-h-[42vh] lg:max-h-[80vh]' : 'max-h-[78vh]',
      ]"
      loading="lazy"
      decoding="async"
      @load="loaded = true"
    />
    <p v-else class="px-8 text-center text-sm text-neutral-500">
      {{ prompt.promptZh || prompt.promptEn || 'No image' }}
    </p>
  </div>
</template>
