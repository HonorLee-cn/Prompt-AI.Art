<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import MeLayout from '../components/MeLayout.vue';
import PromptLightbox from '../components/PromptLightbox.vue';
import ReportDialog from '../components/ReportDialog.vue';
import { api } from '../lib/api';
import { localizedPromptTitle } from '../lib/promptText';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { FavoriteFolder, Prompt } from '../types';

const { t, locale } = useI18n();
const auth = useAuthStore();
const toast = useToastStore();

const folders = ref<FavoriteFolder[]>([]);
const items = ref<Prompt[]>([]);
const selectedFolder = ref('');
const newFolderName = ref('');
const cursor = ref<string | null>(null);
const loading = ref(false);
const selectedIndex = ref<number | null>(null);
const reportTarget = ref<string | null>(null);

function displayTitle(prompt: Prompt): string {
  return localizedPromptTitle(prompt, locale.value) || prompt.promptZh || '';
}

const selectedPrompt = computed(() =>
  selectedIndex.value === null ? null : (items.value[selectedIndex.value] ?? null),
);

const currentFolderName = computed(
  () =>
    folders.value.find((folder) => folder.id === selectedFolder.value)?.name ?? t('me.allFolders'),
);

async function loadFolders(): Promise<void> {
  try {
    folders.value = (await api.getFavoriteFolders()).data;
  } catch {
    folders.value = [];
  }
}

async function loadFavorites(reset = true): Promise<void> {
  loading.value = true;
  try {
    const page = await api.getFavorites({
      limit: 60,
      folderId: selectedFolder.value || undefined,
      cursor: reset ? undefined : (cursor.value ?? undefined),
    });
    items.value = reset ? page.data : [...items.value, ...page.data];
    cursor.value = page.nextCursor;
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    loading.value = false;
  }
}

async function refresh(): Promise<void> {
  await Promise.all([loadFolders(), loadFavorites(true)]);
}

async function createFolder(): Promise<void> {
  const name = newFolderName.value.trim();
  if (!name) return;

  try {
    await api.createFolder(name);
    newFolderName.value = '';
    await loadFolders();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function renameFolder(folder: FavoriteFolder): Promise<void> {
  const name = window.prompt(t('me.folderName'), folder.name);
  if (!name?.trim()) return;

  try {
    await api.updateFolder(folder.id, { name: name.trim() });
    await loadFolders();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function deleteFolder(folder: FavoriteFolder): Promise<void> {
  if (!window.confirm(t('me.deleteFolder'))) return;

  try {
    await api.deleteFolder(folder.id);
    if (selectedFolder.value === folder.id) selectedFolder.value = '';
    await refresh();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function move(promptId: string, folderId: string): Promise<void> {
  try {
    await api.moveFavorite(promptId, folderId || null);
    await refresh();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function remove(promptId: string): Promise<void> {
  try {
    await api.unfavorite(promptId);
    items.value = items.value.filter((item) => item.id !== promptId);
    selectedIndex.value = null;
    await loadFolders();
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

function openAt(index: number): void {
  selectedIndex.value = index;
}

function closeLightbox(): void {
  selectedIndex.value = null;
}

function previousPrompt(): void {
  if (selectedIndex.value !== null && selectedIndex.value > 0) selectedIndex.value -= 1;
}

function nextPrompt(): void {
  if (selectedIndex.value !== null && selectedIndex.value < items.value.length - 1) {
    selectedIndex.value += 1;
  }
}

async function sharePrompt(prompt: Prompt): Promise<void> {
  const url = `${window.location.origin}/i/${prompt.shortCode}`;
  try {
    await navigator.clipboard.writeText(url);
    toast.push(t('detail.shareCopied'));
  } catch {
    toast.push(url);
  }
}

onMounted(async () => {
  await auth.init();
  await refresh();
});

watch(selectedFolder, () => void loadFavorites(true));
</script>

<template>
  <MeLayout>
    <header>
      <h1 class="text-2xl font-semibold text-neutral-100">{{ t('me.favoritesTitle') }}</h1>
      <p class="mt-1 text-sm text-neutral-500">{{ t('me.favoritesSubtitle') }}</p>
    </header>

    <div class="mt-6 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside class="space-y-3">
        <button
          type="button"
          class="w-full rounded-xl px-3 py-2 text-left text-sm transition"
          :class="
            selectedFolder === ''
              ? 'bg-sky-500/15 text-sky-200'
              : 'text-neutral-400 hover:bg-white/5'
          "
          @click="selectedFolder = ''"
        >
          {{ t('me.allFolders') }}
        </button>

        <div
          v-for="folder in folders"
          :key="folder.id"
          class="group flex items-center gap-1 rounded-xl px-2 py-1"
          :class="selectedFolder === folder.id ? 'bg-sky-500/15' : 'hover:bg-white/5'"
        >
          <button
            type="button"
            class="min-w-0 flex-1 truncate px-1 py-1 text-left text-sm"
            :class="selectedFolder === folder.id ? 'text-sky-200' : 'text-neutral-400'"
            @click="selectedFolder = folder.id"
          >
            {{ folder.name }}
            <span class="ml-1 text-[10px] text-neutral-600">{{ folder.count ?? 0 }}</span>
          </button>
          <button
            type="button"
            class="hidden text-[10px] text-neutral-500 hover:text-neutral-300 group-hover:block"
            @click="renameFolder(folder)"
          >
            {{ t('me.rename') }}
          </button>
          <button
            type="button"
            class="hidden text-[10px] text-rose-300/70 hover:text-rose-200 group-hover:block"
            @click="deleteFolder(folder)"
          >
            ×
          </button>
        </div>

        <div class="pt-2">
          <input
            v-model="newFolderName"
            :placeholder="t('me.folderName')"
            class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            @keydown.enter="createFolder"
          />
          <button
            type="button"
            class="mt-2 w-full rounded-xl border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
            @click="createFolder"
          >
            + {{ t('me.newFolder') }}
          </button>
        </div>
      </aside>

      <div>
        <div class="flex items-center justify-between">
          <h2 class="text-sm text-neutral-400">{{ currentFolderName }}</h2>
          <span class="text-xs text-neutral-600">{{ items.length }}</span>
        </div>

        <div
          v-if="loading && items.length === 0"
          class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          <div
            v-for="index in 6"
            :key="index"
            class="h-64 animate-pulse rounded-2xl bg-white/[0.03]"
          />
        </div>

        <div
          v-else-if="items.length === 0"
          class="mt-10 rounded-2xl border border-white/10 p-10 text-center"
        >
          <p class="text-neutral-300">{{ t('me.noFavorites') }}</p>
          <p class="mt-2 text-sm text-neutral-500">{{ t('me.noFavoritesHint') }}</p>
        </div>

        <div v-else class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <article
            v-for="(prompt, index) in items"
            :key="prompt.id"
            class="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]"
          >
            <button type="button" class="block w-full text-left" @click="openAt(index)">
              <img
                v-if="prompt.media[0]"
                :src="prompt.media[0].variants['m'] ?? prompt.media[0].url"
                :alt="displayTitle(prompt)"
                class="aspect-[4/3] w-full object-cover"
                loading="lazy"
              />
              <div
                v-else
                class="flex aspect-[4/3] items-center justify-center bg-white/[0.03] text-sm text-neutral-500"
              >
                {{ displayTitle(prompt) }}
              </div>
            </button>

            <div class="space-y-3 p-4">
              <button type="button" class="block w-full text-left" @click="openAt(index)">
                <h3 class="truncate text-sm text-neutral-200">
                  {{ displayTitle(prompt) || prompt.promptEn }}
                </h3>
                <p class="mt-1 truncate text-xs text-neutral-500">
                  {{ prompt.author.nickname || prompt.author.username }}
                </p>
              </button>

              <div class="flex items-center gap-2" @click.stop>
                <select
                  class="min-w-0 flex-1 rounded-lg border border-white/10 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-300"
                  :value="prompt.favoriteFolderId ?? ''"
                  @change="move(prompt.id, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="">{{ t('me.allFolders') }}</option>
                  <option v-for="folder in folders" :key="folder.id" :value="folder.id">
                    {{ folder.name }}
                  </option>
                </select>
                <button
                  type="button"
                  class="text-xs text-rose-300/80 hover:text-rose-200"
                  @click="remove(prompt.id)"
                >
                  {{ t('me.remove') }}
                </button>
              </div>
            </div>
          </article>
        </div>

        <div v-if="cursor" class="mt-6 text-center">
          <button
            type="button"
            class="rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300"
            @click="loadFavorites(false)"
          >
            {{ t('me.loadMore') }}
          </button>
        </div>
      </div>
    </div>

    <PromptLightbox
      v-if="selectedPrompt"
      :prompt="selectedPrompt"
      :has-prev="(selectedIndex ?? 0) > 0"
      :has-next="(selectedIndex ?? 0) < items.length - 1"
      @close="closeLightbox"
      @prev="previousPrompt"
      @next="nextPrompt"
      @favorite="remove(selectedPrompt.id)"
      @share="sharePrompt(selectedPrompt)"
      @report="reportTarget = selectedPrompt.id"
    />

    <ReportDialog
      v-if="reportTarget"
      :prompt-id="reportTarget"
      @close="reportTarget = null"
      @submitted="reportTarget = null"
    />
  </MeLayout>
</template>
