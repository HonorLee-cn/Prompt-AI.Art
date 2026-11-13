<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptDialog from '../components/AdminPromptDialog.vue';
import { adminApi } from '../lib/api';
import type { Prompt } from '../types';

const q = ref('');
const status = ref('');
const items = ref<Prompt[]>([]);
const cursor = ref<string | null>(null);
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

async function load(reset = true): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  try {
    const page = await adminApi.prompts({
      q: q.value || undefined,
      status: status.value || undefined,
      cursor: reset ? undefined : (cursor.value ?? undefined),
      limit: 24,
    });
    items.value = reset ? page.data : [...items.value, ...page.data];
    cursor.value = page.nextCursor;
  } finally {
    loading.value = false;
  }
}

async function onUpdated(_prompt: Prompt): Promise<void> {
  dialogOpen.value = false;
  selectedPrompt.value = null;
  await load(true);
}

function openPrompt(prompt: Prompt): void {
  selectedPrompt.value = prompt;
  dialogOpen.value = true;
}

onMounted(() => void load(true));

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void load(true), 300);
});

watch(status, () => void load(true));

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
      <div class="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div
          v-if="loading && items.length === 0"
          class="h-64 animate-pulse bg-white/[0.03]"
        />
        <div
          v-else-if="items.length === 0"
          class="p-12 text-center text-sm text-neutral-500"
        >
          没有匹配内容
        </div>

        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="flex w-full items-center gap-4 border-b border-white/5 px-4 py-3 text-left transition last:border-b-0 hover:bg-white/[0.03]"
          @click="openPrompt(item)"
        >
          <img
            v-if="item.media[0]"
            :src="item.media[0].variants['s'] ?? item.media[0].url"
            alt=""
            class="h-12 w-12 shrink-0 rounded-lg object-cover"
          />
          <div v-else class="h-12 w-12 shrink-0 rounded-lg bg-white/5" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm text-neutral-200">
              {{ item.title || item.promptZh || '未命名' }}
            </p>
            <p class="truncate text-xs text-neutral-500">
              {{ item.author.nickname || item.author.username }} ·
              {{ new Date(item.createdAt).toLocaleDateString() }}
            </p>
          </div>
          <span
            class="shrink-0 rounded-full px-2 py-0.5 text-[10px]"
            :class="
              item.deletedAt || item.review?.blockedAt
                ? 'bg-rose-500/15 text-rose-200'
                : item.review?.status === 'pending'
                  ? 'bg-amber-500/15 text-amber-200'
                  : item.isPublic
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-white/5 text-neutral-400'
            "
          >
            {{ statusLabel(item) }}
          </span>
          <span class="shrink-0 text-xs text-sky-300">处理 →</span>
        </button>
      </div>

      <div v-if="cursor" class="mt-4 text-center">
        <button
          type="button"
          class="rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300"
          @click="load(false)"
        >
          加载更多
        </button>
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
