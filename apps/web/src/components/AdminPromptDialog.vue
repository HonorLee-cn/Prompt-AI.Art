<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import AdminPromptEditor from './AdminPromptEditor.vue';
import type { Prompt } from '../types';

const props = withDefaults(
  defineProps<{
    open: boolean;
    prompt: Prompt | null;
    title?: string;
  }>(),
  {
    title: '内容处理',
  },
);

const emit = defineEmits<{
  close: [];
  updated: [Prompt];
}>();

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close');
}

function sync(open: boolean): void {
  if (open) {
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
  } else {
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  }
}

watch(() => props.open, sync, { immediate: true });

onBeforeUnmount(() => {
  document.body.style.overflow = '';
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && prompt"
      v-backdrop-close="() => emit('close')"
      class="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-6"
    >
      <div
        class="flex max-h-[92vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-3xl border border-white/15 bg-neutral-950 shadow-[0_30px_120px_rgba(0,0,0,0.65)]"
      >
        <header class="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div class="min-w-0">
            <p class="text-[11px] uppercase tracking-[0.24em] text-sky-300/70">ADMIN</p>
            <h2 class="mt-1 truncate text-lg font-medium text-neutral-100">
              {{ title }} · {{ prompt.title || prompt.titleEn || prompt.promptZh || '未命名' }}
            </h2>
          </div>
          <button
            type="button"
            class="shrink-0 rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-400 transition hover:border-white/25 hover:text-white"
            @click="emit('close')"
          >
            关闭 Esc
          </button>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
          <AdminPromptEditor
            :key="prompt.id"
            :prompt="prompt"
            @updated="(updated) => emit('updated', updated)"
          />
        </div>
      </div>
    </div>
  </Teleport>
</template>
