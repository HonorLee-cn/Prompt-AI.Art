<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { api } from '../lib/api';
import { useToastStore } from '../stores/toast';

const props = defineProps<{ promptId: string }>();
const emit = defineEmits<{ close: []; submitted: [] }>();
const { t } = useI18n();
const toast = useToastStore();

const reason = ref<'copyright' | 'nsfw' | 'spam' | 'other'>('copyright');
const detail = ref('');
const submitting = ref(false);
const error = ref('');

async function submit(): Promise<void> {
  submitting.value = true;
  error.value = '';

  try {
    await api.report(props.promptId, reason.value, detail.value || undefined);
    toast.push(t('report.thanks'));
    emit('submitted');
    emit('close');
  } catch {
    error.value = t('report.failed');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-backdrop-close="() => emit('close')"
      class="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div class="w-full max-w-md rounded-2xl border border-white/10 bg-neutral-900 p-6 shadow-2xl">
        <h2 class="text-lg font-medium text-neutral-100">{{ t('report.title') }}</h2>
        <p class="mt-1 text-sm text-neutral-400">{{ t('report.hint') }}</p>

        <div class="mt-5 space-y-2">
          <label
            v-for="item in ['copyright', 'nsfw', 'spam', 'other'] as const"
            :key="item"
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-sm text-neutral-300 transition hover:border-white/20"
            :class="reason === item ? 'border-sky-400/50 bg-sky-400/10 text-white' : ''"
          >
            <input v-model="reason" type="radio" :value="item" class="accent-sky-400" />
            {{ t(`report.${item}`) }}
          </label>
        </div>

        <textarea
          v-model="detail"
          rows="3"
          maxlength="1000"
          :placeholder="t('report.detailPlaceholder')"
          class="mt-4 w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />

        <p v-if="error" class="mt-2 text-sm text-rose-300">{{ error }}</p>

        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-full px-4 py-2 text-sm text-neutral-400 hover:text-neutral-200"
            @click="emit('close')"
          >
            {{ t('report.cancel') }}
          </button>
          <button
            type="button"
            class="rounded-full bg-rose-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-400 disabled:opacity-50"
            :disabled="submitting"
            @click="submit"
          >
            {{ t('report.submit') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
