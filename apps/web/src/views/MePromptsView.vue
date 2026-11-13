<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import MeLayout from '../components/MeLayout.vue';
import MyPromptCard from '../components/MyPromptCard.vue';
import TagBar from '../components/TagBar.vue';
import { api } from '../lib/api';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { Prompt, Tag } from '../types';

const { t } = useI18n();
const auth = useAuthStore();
const toast = useToastStore();

const q = ref('');
const status = ref('');
const tags = ref<Tag[]>([]);
const selectedTags = ref<string[]>([]);
const items = ref<Prompt[]>([]);
const cursor = ref<string | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const selected = ref<string[]>([]);
let searchTimer: number | undefined;

const allSelected = computed(
  () => items.value.length > 0 && items.value.every((item) => selected.value.includes(item.id)),
);

async function load(reset = true): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  try {
    const page = await api.getMyPrompts({
      limit: 24,
      cursor: reset ? undefined : (cursor.value ?? undefined),
      q: q.value || undefined,
      tags: selectedTags.value.join(',') || undefined,
      status: status.value || undefined,
    });
    items.value = reset ? page.data : [...items.value, ...page.data];
    cursor.value = page.nextCursor;
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (!cursor.value || loadingMore.value) return;
  loadingMore.value = true;
  await load(false);
}

function toggleTag(slug: string): void {
  selectedTags.value = selectedTags.value.includes(slug)
    ? selectedTags.value.filter((item) => item !== slug)
    : [...selectedTags.value, slug];
  void load(true);
}

function clearTags(): void {
  selectedTags.value = [];
  void load(true);
}

function toggleSelect(id: string): void {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((item) => item !== id)
    : [...selected.value, id];
}

function selectAll(): void {
  selected.value = allSelected.value ? [] : items.value.map((item) => item.id);
}

function replacePrompt(prompt: Prompt): void {
  const index = items.value.findIndex((item) => item.id === prompt.id);
  if (index >= 0) items.value[index] = prompt;
}

async function publish(prompt: Prompt): Promise<void> {
  try {
    const response = await api.publishPrompt(prompt.id);
    replacePrompt(response.prompt);
    toast.push(t('me.publish'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function unpublish(prompt: Prompt): Promise<void> {
  try {
    const response = await api.unpublishPrompt(prompt.id);
    replacePrompt(response.prompt);
    toast.push(t('me.unpublish'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function remove(prompt: Prompt): Promise<void> {
  if (!window.confirm(t('me.deleteConfirm'))) return;
  try {
    await api.deletePrompt(prompt.id);
    items.value = items.value.filter((item) => item.id !== prompt.id);
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function batchDelete(): Promise<void> {
  if (selected.value.length === 0) return;
  if (!window.confirm(`${t('me.batchDelete')} (${selected.value.length})`)) return;

  try {
    await api.batchDeletePrompts(selected.value);
    items.value = items.value.filter((item) => !selected.value.includes(item.id));
    selected.value = [];
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

onMounted(async () => {
  await auth.init();
  try {
    tags.value = (await api.getPopularTags(30)).data;
  } catch {
    tags.value = [];
  }
  await load(true);
});

watch(q, () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => void load(true), 300);
});

watch(status, () => void load(true));

onBeforeUnmount(() => window.clearTimeout(searchTimer));
</script>

<template>
  <MeLayout>
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold text-neutral-100">{{ t('me.listTitle') }}</h1>
        <p class="mt-1 text-sm text-neutral-500">{{ t('me.listSubtitle') }}</p>
      </div>
      <div class="flex gap-2">
        <RouterLink
          :to="localePath('/me/reverse')"
          class="rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
        >
          {{ t('me.reverse') }}
        </RouterLink>
        <RouterLink
          :to="localePath('/me/prompts/new')"
          class="rounded-full bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400"
        >
          + {{ t('me.newPrompt') }}
        </RouterLink>
      </div>
    </header>

    <div class="mt-6 flex flex-col gap-3">
      <div class="flex flex-col gap-3 sm:flex-row">
        <input
          v-model="q"
          type="search"
          :placeholder="t('me.searchPlaceholder')"
          class="flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
        <select
          v-model="status"
          class="rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300 outline-none focus:border-sky-400/50"
        >
          <option value="">{{ t('me.allStatuses') }}</option>
          <option value="private">{{ t('me.statusPrivate') }}</option>
          <option value="pending">{{ t('me.statusPending') }}</option>
          <option value="public">{{ t('me.statusPublic') }}</option>
          <option value="approved">{{ t('me.statusHidden') }}</option>
        </select>
      </div>

      <TagBar :tags="tags" :selected="selectedTags" @toggle="toggleTag" @clear="clearTags" />

      <div class="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
        <button type="button" class="hover:text-neutral-300" @click="selectAll">
          {{ t('me.selectAll') }}
        </button>
        <span v-if="selected.length > 0">{{
          t('me.selectedCount', { count: selected.length })
        }}</span>
        <button
          v-if="selected.length > 0"
          type="button"
          class="text-rose-300 hover:text-rose-200"
          @click="batchDelete"
        >
          {{ t('me.batchDelete') }}
        </button>
      </div>
    </div>

    <div v-if="loading && items.length === 0" class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="index in 6"
        :key="index"
        class="h-72 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
      />
    </div>

    <div
      v-else-if="items.length === 0"
      class="mt-10 rounded-2xl border border-white/10 p-10 text-center"
    >
      <p class="text-neutral-300">{{ t('me.empty') }}</p>
      <p class="mt-2 text-sm text-neutral-500">{{ t('me.emptyHint') }}</p>
    </div>

    <div v-else class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <MyPromptCard
        v-for="prompt in items"
        :key="prompt.id"
        :prompt="prompt"
        :selected="selected.includes(prompt.id)"
        @toggle="toggleSelect(prompt.id)"
        @delete="remove(prompt)"
        @publish="publish(prompt)"
        @unpublish="unpublish(prompt)"
      />
    </div>

    <div v-if="cursor" class="mt-6 text-center">
      <button
        type="button"
        class="rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white disabled:opacity-50"
        :disabled="loadingMore"
        @click="loadMore"
      >
        {{ t('me.loadMore') }}
      </button>
    </div>
  </MeLayout>
</template>
