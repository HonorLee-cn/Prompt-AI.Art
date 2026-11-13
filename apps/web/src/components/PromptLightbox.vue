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
      class="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm"
      @click.self="emit('close')"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >
      <div class="mx-auto flex h-full w-full max-w-7xl flex-col px-3 py-3 sm:px-6 sm:py-5">
        <div class="flex items-center justify-between pb-3">
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 disabled:opacity-30"
              :disabled="!hasPrev"
              @click="emit('prev')"
            >
              ←
            </button>
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 disabled:opacity-30"
              :disabled="!hasNext"
              @click="emit('next')"
            >
              →
            </button>
          </div>
          <button
            type="button"
            class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
            @click="emit('close')"
          >
            {{ t('detail.close') }} Esc
          </button>
        </div>

        <div
          class="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(0,1.5fr)_minmax(22rem,1fr)]"
        >
          <div class="min-h-0 overflow-hidden">
            <PromptMedia :prompt="prompt" variant="l" />
          </div>
          <div
            class="min-h-0 overflow-y-auto rounded-2xl border border-white/10 bg-neutral-950/80 p-5"
          >
            <PromptInfo
              :prompt="prompt"
              show-open-link
              @favorite="emit('favorite')"
              @report="emit('report')"
              @share="emit('share')"
            />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
