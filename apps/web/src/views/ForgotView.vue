<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AuthShell from '../components/AuthShell.vue';
import { api } from '../lib/api';
import { localePath } from '../router';

const { t } = useI18n();
const email = ref('');
const sent = ref(false);
const submitting = ref(false);

async function submit(): Promise<void> {
  submitting.value = true;
  try {
    await api.forgotPassword(email.value);
    sent.value = true;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthShell :title="t('auth.forgotTitle')" :subtitle="t('auth.forgotHint')">
    <p
      v-if="sent"
      class="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
    >
      {{ t('auth.emailSent') }}
    </p>

    <form v-else class="space-y-4" @submit.prevent="submit">
      <input
        v-model="email"
        type="email"
        autocomplete="email"
        :placeholder="t('auth.email')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <button
        type="submit"
        class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:opacity-50"
        :disabled="submitting"
      >
        {{ t('auth.sendReset') }}
      </button>
    </form>

    <template #footer>
      <RouterLink :to="localePath('/login')" class="text-sky-300 hover:text-sky-200">
        {{ t('auth.backToLogin') }}
      </RouterLink>
    </template>
  </AuthShell>
</template>
