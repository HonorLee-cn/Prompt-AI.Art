<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AuthShell from '../components/AuthShell.vue';
import { ApiError } from '../lib/api';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const identifier = ref('');
const password = ref('');
const error = ref('');
const submitting = ref(false);

async function submit(): Promise<void> {
  error.value = '';
  submitting.value = true;

  try {
    await auth.login(identifier.value, password.value);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '';
    const safeRedirect =
      redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : localePath('/gallery');
    await router.push(safeRedirect);
  } catch (caught) {
    error.value =
      caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS'
        ? t('auth.invalidCredentials')
        : t('auth.genericError');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthShell :title="t('auth.loginTitle')" :subtitle="t('auth.loginSubtitle')">
    <form class="space-y-4" @submit.prevent="submit">
      <input
        v-model="identifier"
        type="text"
        autocomplete="username"
        :placeholder="t('auth.identifier')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <input
        v-model="password"
        type="password"
        autocomplete="current-password"
        :placeholder="t('auth.password')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />

      <p v-if="error" class="text-sm text-rose-300">{{ error }}</p>

      <button
        type="submit"
        class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:opacity-50"
        :disabled="submitting"
      >
        {{ t('auth.submitLogin') }}
      </button>
    </form>

    <div class="mt-4 flex items-center justify-between text-xs text-neutral-500">
      <RouterLink :to="localePath('/forgot')" class="hover:text-neutral-300">
        {{ t('auth.forgot') }}
      </RouterLink>
      <RouterLink :to="localePath('/register')" class="hover:text-neutral-300">
        {{ t('auth.noAccount') }} {{ t('auth.register') }}
      </RouterLink>
    </div>
  </AuthShell>
</template>
