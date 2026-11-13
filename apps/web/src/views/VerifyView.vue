<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AuthShell from '../components/AuthShell.vue';
import { api } from '../lib/api';
import { localePath } from '../router';

const { t } = useI18n();
const route = useRoute();

const state = ref<'loading' | 'success' | 'error'>('loading');

onMounted(async () => {
  const token = typeof route.query.token === 'string' ? route.query.token : '';
  if (!token) {
    state.value = 'error';
    return;
  }

  try {
    await api.verifyEmail(token);
    state.value = 'success';
  } catch {
    state.value = 'error';
  }
});
</script>

<template>
  <AuthShell :title="t('auth.verifyTitle')">
    <p v-if="state === 'loading'" class="text-sm text-neutral-400">{{ t('auth.verifying') }}</p>
    <p v-else-if="state === 'success'" class="text-sm text-emerald-200">
      {{ t('auth.verifySuccess') }}
    </p>
    <p v-else class="text-sm text-rose-300">{{ t('auth.verifyFailed') }}</p>

    <template #footer>
      <RouterLink :to="localePath('/login')" class="text-sky-300 hover:text-sky-200">
        {{ t('auth.backToLogin') }}
      </RouterLink>
    </template>
  </AuthShell>
</template>
