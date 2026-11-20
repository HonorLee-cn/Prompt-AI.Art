<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { AdminSettings } from '../types';

const props = defineProps<{ kind: 'reverse' | 'translation' }>();

const loading = ref(true);
const saving = ref(false);
const message = ref('');
const prompt = ref('');

const isReverse = computed(() => props.kind === 'reverse');
const title = computed(() => (isReverse.value ? '反推提示词' : '翻译提示词'));
const subtitle = computed(() =>
  isReverse.value
    ? '控制图片反推时发送给 AI 的系统提示词；留空使用内置默认提示词。'
    : '控制中英文互译时发送给 AI 的系统提示词；留空使用内置翻译指令。',
);
const placeholder = computed(() =>
  isReverse.value ? '留空使用系统默认反推提示词' : '留空使用系统默认翻译提示词',
);

function apply(settings: AdminSettings): void {
  prompt.value = (isReverse.value ? settings.reversePrompt : settings.translationPrompt) ?? '';
}

async function load(): Promise<void> {
  const kind = props.kind;
  loading.value = true;
  message.value = '';
  try {
    const settings = (await adminApi.settings()).settings;
    if (props.kind !== kind) return;
    apply(settings);
  } finally {
    if (props.kind === kind) loading.value = false;
  }
}

async function save(): Promise<void> {
  saving.value = true;
  message.value = '';
  try {
    const value = prompt.value.trim() || null;
    const response = await adminApi.updateSettings(
      isReverse.value ? { reversePrompt: value } : { translationPrompt: value },
    );
    apply(response.settings);
    message.value = '提示词已保存';
  } catch {
    message.value = '保存失败';
  } finally {
    saving.value = false;
  }
}

watch(() => props.kind, () => void load(), { immediate: true });
</script>

<template>
  <AdminLayout>
    <div v-if="loading" class="max-w-4xl h-64 animate-pulse rounded-2xl bg-white/[0.03]" />

    <div v-else class="max-w-4xl">
      <header>
        <p class="text-xs uppercase tracking-[0.3em] text-sky-300/80">PROMPT SETTINGS</p>
        <h1 class="mt-2 text-2xl font-semibold text-neutral-100">{{ title }}</h1>
        <p class="mt-2 text-sm leading-6 text-neutral-500">{{ subtitle }}</p>
      </header>

      <section class="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <label class="space-y-2 text-xs text-neutral-500">
          系统提示词
          <textarea
            v-model="prompt"
            rows="18"
            :placeholder="placeholder"
            class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-7 text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
          />
        </label>
        <div class="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            class="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
            :disabled="saving"
            @click="save"
          >
            {{ saving ? '保存中…' : '保存提示词' }}
          </button>
          <button
            type="button"
            class="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-neutral-400 transition hover:border-white/25 hover:text-white"
            @click="prompt = ''"
          >
            清空
          </button>
          <p v-if="message" class="text-xs text-neutral-400">{{ message }}</p>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>
