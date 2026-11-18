<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptDialog from '../components/AdminPromptDialog.vue';
import { adminApi } from '../lib/api';
import { localizedTagName } from '../lib/tagLabel';
import { useAdminStore } from '../stores/admin';
import type { AdminReport, Prompt } from '../types';

const admin = useAdminStore();
const tab = ref<'pending' | 'reports'>('pending');
const pending = ref<Prompt[]>([]);
const reports = ref<AdminReport[]>([]);
const selectedPrompt = ref<Prompt | null>(null);
const dialogOpen = ref(false);
const loading = ref(true);
const reportMessage = ref('');

const reasonLabel: Record<string, string> = {
  copyright: '版权',
  nsfw: '不适内容',
  spam: '垃圾广告',
  other: '其他',
};

async function load(): Promise<void> {
  loading.value = true;
  try {
    const queue = await adminApi.queue();
    pending.value = queue.pending;
    reports.value = queue.reports;
    if (
      selectedPrompt.value &&
      !pending.value.some((item) => item.id === selectedPrompt.value?.id)
    ) {
      selectedPrompt.value = null;
      dialogOpen.value = false;
    }
    await admin.refresh();
  } finally {
    loading.value = false;
  }
}

async function onUpdated(_prompt: Prompt): Promise<void> {
  dialogOpen.value = false;
  selectedPrompt.value = null;
  await load();
}

async function resolve(report: AdminReport, action: 'resolve' | 'dismiss'): Promise<void> {
  try {
    await adminApi.resolveReport(report.id, action);
    reportMessage.value = action === 'resolve' ? '已处理' : '已忽略';
    await load();
  } catch {
    reportMessage.value = '操作失败';
  }
}

async function viewReportPrompt(report: AdminReport): Promise<void> {
  try {
    const response = await adminApi.prompt(report.promptId);
    selectedPrompt.value = response.prompt;
    dialogOpen.value = true;
  } catch {
    reportMessage.value = '内容不存在';
  }
}

function openPrompt(prompt: Prompt): void {
  selectedPrompt.value = prompt;
  dialogOpen.value = true;
}

onMounted(() => void load());
</script>

<template>
  <AdminLayout>
    <div class="grid gap-3 sm:grid-cols-4">
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p class="text-xs text-neutral-500">待审核</p>
        <p class="mt-1 text-2xl text-amber-200">{{ admin.stats.pending }}</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p class="text-xs text-neutral-500">待处理举报</p>
        <p class="mt-1 text-2xl text-rose-200">{{ admin.stats.openReports }}</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p class="text-xs text-neutral-500">今日新增</p>
        <p class="mt-1 text-2xl text-neutral-200">{{ admin.stats.createdToday }}</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p class="text-xs text-neutral-500">公开总数</p>
        <p class="mt-1 text-2xl text-emerald-200">{{ admin.stats.public }}</p>
      </div>
    </div>

    <div class="mt-5 flex gap-2">
      <button
        type="button"
        class="rounded-full px-4 py-1.5 text-sm"
        :class="tab === 'pending' ? 'bg-sky-500/15 text-sky-200' : 'text-neutral-500'"
        @click="tab = 'pending'"
      >
        待审核 {{ pending.length }}
      </button>
      <button
        type="button"
        class="rounded-full px-4 py-1.5 text-sm"
        :class="tab === 'reports' ? 'bg-rose-500/15 text-rose-200' : 'text-neutral-500'"
        @click="tab = 'reports'"
      >
        举报 {{ reports.length }}
      </button>
    </div>

    <div v-if="loading" class="mt-4 h-64 animate-pulse rounded-2xl bg-white/[0.03]" />

    <div v-else-if="tab === 'pending'" class="mt-4">
      <div class="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div
          v-if="pending.length === 0"
          class="p-12 text-center text-sm text-neutral-500"
        >
          待审核队列为空
        </div>

        <button
          v-for="item in pending"
          :key="item.id"
          type="button"
          class="flex w-full items-center gap-4 border-b border-white/5 px-4 py-3 text-left transition last:border-b-0 hover:bg-white/[0.03]"
          @click="openPrompt(item)"
        >
          <img
            v-if="item.media[0]"
            :src="item.media[0].variants['s'] ?? item.media[0].url"
            alt=""
            class="h-14 w-14 shrink-0 rounded-xl object-cover"
          />
          <div
            v-else
            class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/5 text-xs text-neutral-600"
          >
            无图
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm text-neutral-200">
              {{ item.title || item.titleEn || item.promptZh || '未命名' }}
            </p>
            <p class="mt-1 truncate text-xs text-neutral-500">
              {{ item.author.nickname || item.author.username }} ·
              {{ new Date(item.createdAt).toLocaleString() }}
            </p>
            <p class="mt-1 truncate text-[11px] text-neutral-600">
              {{ item.tags.map((tag) => localizedTagName(tag, 'zh')).join(' / ') || '无标签' }}
            </p>
          </div>
          <span class="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-200">
            待审核
          </span>
          <span class="shrink-0 text-xs text-sky-300">处理 →</span>
        </button>
      </div>
    </div>

    <div v-else class="mt-4 space-y-3">
      <p v-if="reportMessage" class="text-xs text-neutral-400">{{ reportMessage }}</p>
      <div
        v-if="reports.length === 0"
        class="rounded-2xl border border-white/10 p-10 text-center text-sm text-neutral-500"
      >
        没有待处理举报
      </div>

      <article
        v-for="report in reports"
        :key="report.id"
        class="rounded-2xl border border-white/10 bg-white/[0.02] p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm text-neutral-200">
              {{ report.promptTitle || report.promptSlug }}
            </p>
            <p class="mt-1 text-xs text-neutral-500">
              {{ reasonLabel[report.reason] ?? report.reason }} ·
              {{ new Date(report.createdAt).toLocaleString() }}
            </p>
            <p v-if="report.detail" class="mt-2 text-sm text-neutral-400">{{ report.detail }}</p>
          </div>
          <div class="flex gap-2 text-xs">
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1 text-neutral-300"
              @click="viewReportPrompt(report)"
            >
              查看
            </button>
            <button
              type="button"
              class="rounded-full border border-emerald-400/20 px-3 py-1 text-emerald-200"
              @click="resolve(report, 'resolve')"
            >
              已处理
            </button>
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1 text-neutral-400"
              @click="resolve(report, 'dismiss')"
            >
              忽略
            </button>
          </div>
        </div>
      </article>
    </div>

    <AdminPromptDialog
      :open="dialogOpen"
      :prompt="selectedPrompt"
      title="审核内容"
      @close="dialogOpen = false"
      @updated="onUpdated"
    />
  </AdminLayout>
</template>
