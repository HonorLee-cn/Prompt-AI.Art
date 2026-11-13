<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptDialog from '../components/AdminPromptDialog.vue';
import { adminApi } from '../lib/api';
import type { Prompt } from '../types';

const q = ref('');
const status = ref('');
const items = ref<Prompt[]>([]);
const nextCursor = ref<string | null>(null);
const pageIndex = ref(0);
const cursorHistory = ref<Array<string | null>>([null]);
const loading = ref(false);
const selectedPrompt = ref<Prompt | null>(null);
const dialogOpen = ref(false);
let timer: number | undefined;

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

onMounted(() => void resetPage());

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void resetPage(), 300);
});

watch(status, () => void resetPage());

onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <AdminLayout>
    <div class="flex flex-col gap-3 sm:flex-row">
      <input
        v-model="q"
        type="search"
        placeholder="搜索标题、提示词、作者…"
        class="flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
      />
      <select
        v-model="status"
        class="rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300"
      >
        <option value="">全部（未删除）</option>
        <option value="pending">待审核</option>
        <option value="public">已公开</option>
        <option value="private">私有</option>
        <option value="blocked">已下架</option>
        <option value="deleted">已删除</option>
        <option value="all">全部（含删除）</option>
      </select>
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
