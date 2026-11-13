<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptDialog from '../components/AdminPromptDialog.vue';
import { adminApi } from '../lib/api';
import type { Prompt } from '../types';

const q = ref('');
const status = ref('');
const statusOpen = ref(false);
const statusRef = ref<HTMLElement | null>(null);
const items = ref<Prompt[]>([]);
const nextCursor = ref<string | null>(null);
const pageIndex = ref(0);
const cursorHistory = ref<Array<string | null>>([null]);
const loading = ref(false);
const selectedPrompt = ref<Prompt | null>(null);
const dialogOpen = ref(false);
let timer: number | undefined;

const statusOptions = [
  { value: '', label: '全部（未删除）' },
  { value: 'pending', label: '待审核' },
  { value: 'public', label: '已公开' },
  { value: 'private', label: '私有' },
  { value: 'blocked', label: '已下架' },
  { value: 'deleted', label: '已删除' },
  { value: 'all', label: '全部（含删除）' },
];

const statusFilterLabel = computed(
  () => statusOptions.find((option) => option.value === status.value)?.label ?? '全部',
);

function statusLabel(prompt: Prompt): string {
  if (prompt.deletedAt) return '已删除';
  if (prompt.review?.blockedAt) return '已下架';
  if (prompt.review?.status === 'pending') return '待审核';
  if (prompt.isPublic) return '已公开';
  if (prompt.review?.status === 'approved') return '已隐藏';
  return '私有';
}

async function loadPage(cursor: string | null): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  try {
    const page = await adminApi.prompts({
      q: q.value || undefined,
      status: status.value || undefined,
      cursor: cursor ?? undefined,
      limit: 24,
    });
    items.value = page.data;
    nextCursor.value = page.nextCursor;
  } finally {
    loading.value = false;
  }
}

async function resetPage(): Promise<void> {
  pageIndex.value = 0;
  cursorHistory.value = [null];
  await loadPage(null);
}

async function nextPage(): Promise<void> {
  if (!nextCursor.value || loading.value) return;
  const index = pageIndex.value + 1;
  cursorHistory.value[index] = nextCursor.value;
  pageIndex.value = index;
  await loadPage(nextCursor.value);
}

async function previousPage(): Promise<void> {
  if (pageIndex.value === 0 || loading.value) return;
  pageIndex.value -= 1;
  await loadPage(cursorHistory.value[pageIndex.value] ?? null);
}

async function onUpdated(_prompt: Prompt): Promise<void> {
  dialogOpen.value = false;
  selectedPrompt.value = null;
  await loadPage(cursorHistory.value[pageIndex.value] ?? null);
}

function openPrompt(prompt: Prompt): void {
  selectedPrompt.value = prompt;
  dialogOpen.value = true;
}

function setStatus(value: string): void {
  status.value = value;
  statusOpen.value = false;
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!statusOpen.value) return;
  const target = event.target;
  if (target instanceof Node && statusRef.value?.contains(target)) return;
  statusOpen.value = false;
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') statusOpen.value = false;
}

onMounted(() => {
  void resetPage();
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onDocumentKeyDown);
});

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void resetPage(), 300);
});

watch(status, () => void resetPage());

onBeforeUnmount(() => {
  window.clearTimeout(timer);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onDocumentKeyDown);
});
</script>

<template>
  <AdminLayout>
    <div class="flex flex-col gap-3 sm:flex-row">
      <input
        v-model="q"
        type="search"
        placeholder="搜索标题、标签、作者…"
        class="h-[42px] flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
      />

      <div ref="statusRef" class="relative">
        <button
          type="button"
          class="flex h-[42px] min-w-[10rem] items-center justify-between gap-3 rounded-xl border border-white/10 bg-neutral-900/80 px-3 text-sm text-neutral-300 outline-none transition hover:border-white/20 hover:text-white focus-visible:border-sky-400/60"
          aria-haspopup="listbox"
          :aria-expanded="statusOpen"
          @click="statusOpen = !statusOpen"
        >
          <span>{{ statusFilterLabel }}</span>
          <svg
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform duration-200"
            :class="statusOpen ? 'rotate-180 text-sky-300' : ''"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <Transition name="admin-pop">
          <div
            v-if="statusOpen"
            class="absolute right-0 z-40 mt-2 w-48 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 p-1.5 shadow-2xl backdrop-blur"
            role="listbox"
          >
            <button
              v-for="option in statusOptions"
              :key="option.value"
              type="button"
              class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition"
              :class="
                status === option.value
                  ? 'bg-sky-400/10 text-sky-100'
                  : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-200'
              "
              role="option"
              :aria-selected="status === option.value"
              @click="setStatus(option.value)"
            >
              <span>{{ option.label }}</span>
              <svg
                v-if="status === option.value"
                viewBox="0 0 24 24"
                class="h-4 w-4 text-sky-300"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m5 12 4 4L19 6" />
              </svg>
            </button>
          </div>
        </Transition>
      </div>
    </div>

    <div class="mt-4">
      <div
        v-if="loading && items.length === 0"
        class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
      >
        <div
          v-for="index in 10"
          :key="index"
          class="aspect-[4/5] animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
        />
      </div>
      <div
        v-else-if="items.length === 0"
        class="rounded-2xl border border-white/10 p-12 text-center text-sm text-neutral-500"
      >
        没有匹配内容
      </div>

      <div v-else class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] text-left transition hover:border-sky-400/30 hover:bg-white/[0.04]"
          @click="openPrompt(item)"
        >
          <div class="relative aspect-[4/3] overflow-hidden bg-black/30">
            <img
              v-if="item.media[0]"
              :src="item.media[0].variants['s'] ?? item.media[0].url"
              alt=""
              class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
            <div v-else class="flex h-full items-center justify-center text-xs text-neutral-600">
              无图
            </div>
            <span
              class="absolute right-2 top-2 rounded-full border border-black/20 bg-black/55 px-2 py-0.5 text-[10px] text-neutral-100 backdrop-blur-sm"
              :class="
                item.deletedAt || item.review?.blockedAt
                  ? 'text-rose-200'
                  : item.review?.status === 'pending'
                    ? 'text-amber-200'
                    : item.isPublic
                      ? 'text-emerald-200'
                      : 'text-neutral-300'
              "
            >
              {{ statusLabel(item) }}
            </span>
          </div>
          <div class="p-3">
            <p class="truncate text-sm text-neutral-200">
              {{ item.title || item.promptZh || '未命名' }}
            </p>
            <p class="mt-1 truncate text-xs text-neutral-500">
              {{ item.author.nickname || item.author.username }} ·
              {{ new Date(item.createdAt).toLocaleDateString() }}
            </p>
          </div>
        </button>
      </div>

      <div class="mt-5 flex items-center justify-between gap-3">
        <span class="text-xs text-neutral-500">第 {{ pageIndex + 1 }} 页</span>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded-full border border-white/10 px-4 py-2 text-xs text-neutral-300 transition disabled:cursor-not-allowed disabled:opacity-30"
            :disabled="pageIndex === 0 || loading"
            @click="previousPage"
          >
            上一页
          </button>
          <button
            type="button"
            class="rounded-full border border-white/10 px-4 py-2 text-xs text-neutral-300 transition disabled:cursor-not-allowed disabled:opacity-30"
            :disabled="!nextCursor || loading"
            @click="nextPage"
          >
            下一页
          </button>
        </div>
      </div>
    </div>

    <AdminPromptDialog
      :open="dialogOpen"
      :prompt="selectedPrompt"
      title="编辑内容"
      @close="dialogOpen = false"
      @updated="onUpdated"
    />
  </AdminLayout>
</template>

<style scoped>
.admin-pop-enter-active,
.admin-pop-leave-active {
  transition:
    opacity 150ms ease,
    transform 150ms ease;
}

.admin-pop-enter-from,
.admin-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>
