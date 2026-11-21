<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import PromptInfo from './PromptInfo.vue';
import PromptMedia from './PromptMedia.vue';
import type { Prompt } from '../types';

const props = defineProps<{
  prompt: Prompt;
  hasPrev: boolean;
  hasNext: boolean;
}>();
const emit = defineEmits<{
  close: [];
  prev: [];
  next: [];
  favorite: [];
  report: [];
  share: [];
  filterAuthor: [name: string];
}>();
const { t } = useI18n();

let touchStartX = 0;

function onTouchStart(event: TouchEvent): void {
  touchStartX = event.touches[0]?.clientX ?? 0;
}

function onTouchEnd(event: TouchEvent): void {
  const delta = (event.changedTouches[0]?.clientX ?? 0) - touchStartX;
  if (Math.abs(delta) < 60) return;
  if (delta > 0 && props.hasPrev) emit('prev');
  if (delta < 0 && props.hasNext) emit('next');
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close');
  if (event.key === 'ArrowLeft' && props.hasPrev) emit('prev');
  if (event.key === 'ArrowRight' && props.hasNext) emit('next');
}

onMounted(() => {
  document.addEventListener('keydown', onKey);
  document.body.style.overflow = 'hidden';
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey);
  document.body.style.overflow = '';
});
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-2 backdrop-blur-md sm:p-6"
      @click.self="emit('close')"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >
      <div
        class="flex h-[94vh] max-h-[94vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-neutral-900/95 via-neutral-950/95 to-black/95 shadow-[0_30px_120px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
        @click.stop
      >
        <div
          class="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-2.5"
        >
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 disabled:opacity-30"
              :disabled="!hasPrev"
              @click="emit('prev')"
            >
              ←
            </button>
            <button
              type="button"
              class="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 disabled:opacity-30"
              :disabled="!hasNext"
              @click="emit('next')"
            >
              →
            </button>
          </div>
          <button
            type="button"
            class="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white"
            @click="emit('close')"
          >
            {{ t('detail.close') }} Esc
          </button>
        </div>

        <div
          class="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[minmax(0,1.7fr)_minmax(24rem,0.9fr)]"
        >
          <div class="min-h-0 max-h-[42vh] p-2 sm:p-3 lg:max-h-none lg:p-4">
            <PromptMedia :prompt="prompt" variant="l" lightbox />
          </div>
          <div
            class="flex min-h-0 flex-col overflow-hidden border-t border-white/10 bg-black/10 p-4 lg:border-l lg:border-t-0 lg:p-6"
          >
            <PromptInfo
              :prompt="prompt"
              modal
              show-open-link
              @favorite="emit('favorite')"
              @report="emit('report')"
              @share="emit('share')"
              @filter-author="emit('filterAuthor', $event)"
            />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
