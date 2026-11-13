<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptEditor from '../components/AdminPromptEditor.vue';
import { adminApi } from '../lib/api';
import { useAdminStore } from '../stores/admin';
import type { AdminReport, Prompt } from '../types';

const admin = useAdminStore();
const tab = ref<'pending' | 'reports'>('pending');
const pending = ref<Prompt[]>([]);
const reports = ref<AdminReport[]>([]);
const selectedId = ref<string | null>(null);
const loading = ref(true);
const reportMessage = ref('');

const selected = computed(() => pending.value.find((item) => item.id === selectedId.value) ?? null);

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
    if (!selectedId.value || !pending.value.some((item) => item.id === selectedId.value)) {
      selectedId.value = pending.value[0]?.id ?? null;
    }
    await admin.refresh();
  } finally {
    loading.value = false;
  }
}

async function onUpdated(prompt: Prompt): Promise<void> {
  await load();
  if (prompt.review?.status !== 'pending') {
    selectedId.value = pending.value[0]?.id ?? null;
  } else {
    selectedId.value = prompt.id;
  }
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
    selectedId.value = response.prompt.id;
    if (!pending.value.some((item) => item.id === response.prompt.id)) {
      pending.value = [response.prompt, ...pending.value];
    }
    tab.value = 'pending';
  } catch {
    reportMessage.value = '内容不存在';
  }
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

    <div v-else-if="tab === 'pending'" class="mt-4 grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <div class="space-y-2">
        <div
          v-if="pending.length === 0"
          class="rounded-2xl border border-white/10 p-8 text-center text-sm text-neutral-500"
        >
          待审核队列为空
        </div>

        <button
          v-for="item in pending"
          :key="item.id"
          type="button"
          class="flex w-full gap-3 rounded-2xl border p-2 text-left transition"
          :class="
            selectedId === item.id
              ? 'border-sky-400/50 bg-sky-500/10'
              : 'border-white/10 bg-white/[0.02] hover:border-white/20'
          "
          @click="selectedId = item.id"
        >
          <img
            v-if="item.media[0]"
            :src="item.media[0].variants['s'] ?? item.media[0].url"
            alt=""
            class="h-16 w-16 shrink-0 rounded-xl object-cover"
          />
          <div
            v-else
            class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-white/5 text-xs text-neutral-600"
          >
            无图
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm text-neutral-200">
              {{ item.title || item.promptZh || '未命名' }}
            </p>
            <p class="mt-1 truncate text-xs text-neutral-500">
              {{ item.author.nickname || item.author.username }}
            </p>
            <p class="mt-1 text-[11px] text-neutral-600">
              {{ item.tags.map((tag) => tag.nameZh).join(' / ') }}
            </p>
          </div>
        </button>
      </div>

      <div>
        <AdminPromptEditor
          v-if="selected"
          :key="selected.id"
          :prompt="selected"
          @updated="onUpdated"
        />
        <div
          v-else
          class="rounded-2xl border border-white/10 p-10 text-center text-sm text-neutral-500"
        >
          选择左侧待审核内容
        </div>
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
  </AdminLayout>
</template>
