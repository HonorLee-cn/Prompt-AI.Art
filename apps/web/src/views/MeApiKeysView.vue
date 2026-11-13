<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import MeLayout from '../components/MeLayout.vue';
import { api } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { ApiKey } from '../types';

const { t } = useI18n();
const auth = useAuthStore();
const toast = useToastStore();

const keys = ref<ApiKey[]>([]);
const name = ref('');
const expires = ref('');
const createdKey = ref('');
const creating = ref(false);

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

async function load(): Promise<void> {
  try {
    keys.value = (await api.getApiKeys()).data;
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function create(): Promise<void> {
  const keyName = name.value.trim();
  if (!keyName) return;

  creating.value = true;
  try {
    const days = expires.value ? Number(expires.value) : null;
    const result = await api.createApiKey(keyName, days);
    createdKey.value = result.key;
    name.value = '';
    expires.value = '';
    await load();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    creating.value = false;
  }
}

async function rotate(key: ApiKey): Promise<void> {
  if (!window.confirm(t('me.rotateConfirm'))) return;

  try {
    const result = await api.rotateApiKey(key.id);
    createdKey.value = result.key;
    await load();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function revoke(key: ApiKey): Promise<void> {
  if (!window.confirm(t('me.revokeConfirm'))) return;

  try {
    await api.revokeApiKey(key.id);
    await load();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function copyKey(): Promise<void> {
  try {
    await navigator.clipboard.writeText(createdKey.value);
    toast.push(t('me.copied'));
  } catch {
    toast.push(createdKey.value);
  }
}

onMounted(async () => {
  await auth.init();
  await load();
});
</script>

<template>
  <MeLayout>
    <header>
      <h1 class="text-2xl font-semibold text-neutral-100">{{ t('me.apiKeysTitle') }}</h1>
      <p class="mt-1 text-sm text-neutral-500">{{ t('me.apiKeysSubtitle') }}</p>
    </header>

    <div
      v-if="createdKey"
      class="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/[0.06] p-4"
    >
      <p class="text-xs text-amber-200">{{ t('me.keyOnce') }}</p>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <code
          class="min-w-0 flex-1 break-all rounded-xl bg-black/40 px-3 py-2 text-xs text-amber-100"
        >
          {{ createdKey }}
        </code>
        <button
          type="button"
          class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
          @click="copyKey"
        >
          {{ t('me.copy') }}
        </button>
        <button
          type="button"
          class="text-xs text-neutral-500 hover:text-neutral-300"
          @click="createdKey = ''"
        >
          ×
        </button>
      </div>
    </div>

    <section class="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h2 class="text-sm font-medium text-neutral-200">{{ t('me.createKey') }}</h2>
      <div class="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          v-model="name"
          :placeholder="t('me.keyName')"
          class="flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
        <input
          v-model="expires"
          type="number"
          min="1"
          max="3650"
          :placeholder="t('me.noExpiry')"
          class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50 sm:w-36"
        />
        <button
          type="button"
          class="rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
          :disabled="creating || !name.trim()"
          @click="create"
        >
          {{ t('me.create') }}
        </button>
      </div>
      <p class="mt-2 text-xs text-neutral-600">{{ t('me.bindingHint') }}</p>
    </section>

    <div
      v-if="keys.length === 0"
      class="mt-6 rounded-2xl border border-white/10 p-8 text-center text-sm text-neutral-500"
    >
      {{ t('me.noKeys') }}
    </div>

    <div v-else class="mt-6 space-y-3">
      <article
        v-for="key in keys"
        :key="key.id"
        class="rounded-2xl border border-white/10 bg-white/[0.02] p-4"
        :class="key.revokedAt ? 'opacity-50' : ''"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm text-neutral-200">{{ key.name }}</p>
            <p class="mt-1 font-mono text-xs text-neutral-500">
              {{ key.keyPrefix }}…{{ key.last4 }}
            </p>
          </div>
          <div class="flex gap-2 text-xs">
            <button
              v-if="!key.revokedAt"
              type="button"
              class="rounded-full border border-white/10 px-3 py-1 text-neutral-300 hover:text-white"
              @click="rotate(key)"
            >
              {{ t('me.rotate') }}
            </button>
            <button
              v-if="!key.revokedAt"
              type="button"
              class="rounded-full border border-rose-400/20 px-3 py-1 text-rose-300 hover:bg-rose-500/10"
              @click="revoke(key)"
            >
              {{ t('me.revoke') }}
            </button>
            <span v-else class="text-rose-300">{{ t('me.revoked') }}</span>
          </div>
        </div>

        <div class="mt-3 grid gap-2 text-xs text-neutral-500 sm:grid-cols-2">
          <p>
            {{ t('me.lastUsed') }}:
            {{ key.lastUsedAt ? formatDate(key.lastUsedAt) : t('me.never') }}
          </p>
          <p>
            {{ t('me.expires') }}:
            {{ key.expiresAt ? formatDate(key.expiresAt) : t('me.noExpiry') }}
          </p>
          <p class="sm:col-span-2">{{ t('me.scopes') }}: {{ key.scopes.join(', ') }}</p>
        </div>
      </article>
    </div>
  </MeLayout>
</template>
