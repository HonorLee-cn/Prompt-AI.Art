<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import AuthShell from '../components/AuthShell.vue';
import { ApiError } from '../lib/api';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';

const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();

const username = ref('');
const email = ref('');
const nickname = ref('');
const password = ref('');
const confirm = ref('');
const error = ref('');
const submitting = ref(false);

async function submit(): Promise<void> {
  error.value = '';

  if (password.value !== confirm.value) {
    error.value = t('auth.passwordMismatch');
    return;
  }

  submitting.value = true;
  try {
    await auth.register({
      username: username.value,
      email: email.value,
      password: password.value,
      nickname: nickname.value || undefined,
    });
    await router.push(localePath('/gallery'));
  } catch (caught) {
    if (caught instanceof ApiError && caught.details) {
      error.value = caught.message;
    } else {
      error.value = t('auth.genericError');
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AuthShell :title="t('auth.registerTitle')" :subtitle="t('auth.registerSubtitle')">
    <form class="space-y-4" @submit.prevent="submit">
      <input
        v-model="username"
        type="text"
        autocomplete="username"
        :placeholder="t('auth.username')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <input
        v-model="email"
        type="email"
        autocomplete="email"
        :placeholder="t('auth.email')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        required
      />
      <input
        v-model="nickname"
        type="text"
        :placeholder="t('auth.nickname')"
        class="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
      />
      <input
        v-model="password"
        type="password"
        autocomplete="new-password"
        :placeholder="t('auth.password')"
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
        :disabled="submitting"
      >
        {{ t('auth.submitRegister') }}
      </button>
    </form>

    <p class="mt-4 text-xs text-neutral-500">
      {{ t('auth.hasAccount') }}
      <RouterLink :to="localePath('/login')" class="text-sky-300 hover:text-sky-200">
        {{ t('auth.login') }}
      </RouterLink>
    </p>
  </AuthShell>
</template>
