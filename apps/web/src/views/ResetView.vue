<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AuthShell from '../components/AuthShell.vue';
import { api } from '../lib/api';
import { localePath } from '../router';

const { t } = useI18n();
const route = useRoute();

const token = typeof route.query.token === 'string' ? route.query.token : '';
const password = ref('');
const confirm = ref('');
const error = ref('');
const success = ref(false);
const submitting = ref(false);

async function submit(): Promise<void> {
  error.value = '';

  if (password.value !== confirm.value) {
    error.value = t('auth.passwordMismatch');
    return;
  }

  submitting.value = true;
  try {
    await api.resetPassword(token, password.value);
    success.value = true;
  } catch {
    error.value = t('auth.genericError');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthShell :title="t('auth.resetTitle')" :subtitle="t('auth.resetHint')">
    <p
      v-if="success"
      class="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
    >
      {{ t('auth.resetSuccess') }}
    </p>

    <form v-else class="space-y-4" @submit.prevent="submit">
      <input
        v-model="password"
        type="password"
        autocomplete="new-password"
        :placeholder="t('auth.newPassword')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <input
        v-model="confirm"
        type="password"
        autocomplete="new-password"
        :placeholder="t('auth.confirmPassword')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <p v-if="error" class="text-sm text-rose-300">{{ error }}</p>
      <button
        type="submit"
        class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:opacity-50"
        :disabled="submitting || !token"
      >
        {{ t('auth.resetSubmit') }}
      </button>
    </form>

    <template #footer>
      <RouterLink :to="localePath('/login')" class="text-sky-300 hover:text-sky-200">
        {{ t('auth.backToLogin') }}
      </RouterLink>
    </template>
  </AuthShell>
</template>
