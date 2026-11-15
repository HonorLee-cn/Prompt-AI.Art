<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { AdminMediaOverview, MediaMigrationJob } from '../types';

const loading = ref(true);
const busy = ref(false);
const cleaning = ref(false);
const message = ref('');
const overview = ref<AdminMediaOverview | null>(null);
let timer: number | undefined;

const job = computed<MediaMigrationJob | null>(() => overview.value?.job ?? null);
const progress = computed(() => {
  if (!job.value || job.value.total <= 0) return 0;
  return Math.min(100, Math.round((job.value.completed / job.value.total) * 100));
});
const byteProgress = computed(() => {
  if (!job.value || job.value.totalBytes <= 0) return 0;
  return Math.min(100, Math.round((job.value.completedBytes / job.value.totalBytes) * 100));
});
const running = computed(() => job.value?.status === 'running' || job.value?.status === 'pending');
const canStart = computed(() => {
  if (!overview.value) return false;
  const status = job.value?.status;
  return (
    overview.value.settings.storageMode !== 'local' &&
    overview.value.settings.r2Configured &&
    status !== 'running' &&
    status !== 'pending' &&
    status !== 'paused'
  );
});

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function statusLabel(status: MediaMigrationJob['status'] | undefined): string {
  switch (status) {
    case 'pending':
      return '准备中';
    case 'running':
      return '迁移中';
    case 'paused':
      return '已暂停';
    case 'completed':
      return '已完成';
    case 'failed':
      return '部分失败';
    case 'cancelled':
      return '已取消';
    default:
      return '未开始';
  }
}

async function load(): Promise<void> {
  try {
    overview.value = await adminApi.mediaOverview();
  } catch {
    message.value = '读取迁移状态失败';
  } finally {
    loading.value = false;
  }
}

async function purgeDeleted(): Promise<void> {
  const count = overview.value?.deletedPrompts ?? 0;
  if (count === 0) return;
  if (
    !window.confirm(
      `将清理 ${count} 条删除超过 24 小时的提示词图片，包括本地文件和云端对象。清理后这些内容无法再恢复图片，确定继续？`,
    )
  ) {
    return;
  }

  cleaning.value = true;
  message.value = '';
  try {
    const result = await adminApi.purgeDeletedMedia();
    message.value = `已清理 ${result.prompts} 条提示词、${result.media} 张图片，释放 ${formatBytes(result.bytes)}`;
    await load();
  } catch {
    message.value = '清理已删除提示词图片失败';
  } finally {
    cleaning.value = false;
  }
}

async function start(): Promise<void> {
  busy.value = true;
  message.value = '';
  try {
    await adminApi.startMigration();
    message.value = '迁移任务已创建';
    await load();
  } catch {
    message.value = '创建迁移任务失败';
  } finally {
    busy.value = false;
  }
}

async function action(next: 'pause' | 'resume' | 'cancel'): Promise<void> {
  if (!job.value) return;
  busy.value = true;
  message.value = '';
  try {
    await adminApi.setMigration(job.value.id, next);
    message.value = next === 'pause' ? '已暂停' : next === 'resume' ? '已继续' : '已取消';
    await load();
  } catch {
    message.value = '操作失败';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void load();
  timer = window.setInterval(() => {
    if (running.value || job.value?.status === 'paused') void load();
  }, 2000);
});

onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <AdminLayout>
    <div v-if="loading" class="h-64 animate-pulse rounded-2xl bg-white/[0.03]" />

    <div v-else class="space-y-5">
      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-sm text-neutral-200">图片云端迁移</h2>
            <p class="mt-1 text-xs text-neutral-500">
              将尚未上传的图片及全部尺寸变体上传到 R2；任务可暂停、继续和取消，失败图片可重新发起迁移。
            </p>
          </div>
          <span
            class="rounded-full px-2.5 py-1 text-xs"
            :class="
              job?.status === 'running'
                ? 'bg-sky-500/15 text-sky-200'
                : job?.status === 'failed'
                  ? 'bg-rose-500/15 text-rose-200'
                  : 'bg-white/5 text-neutral-400'
            "
          >
            {{ statusLabel(job?.status) }}
          </span>
        </div>

        <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-xl border border-white/5 bg-white/[0.02] p-4">
            <p class="text-xs text-neutral-500">图片总数</p>
            <p class="mt-2 text-xl text-neutral-100">{{ overview?.stats.total ?? 0 }}</p>
          </div>
          <div class="rounded-xl border border-white/5 bg-white/[0.02] p-4">
            <p class="text-xs text-neutral-500">已上云</p>
            <p class="mt-2 text-xl text-emerald-200">{{ overview?.stats.ready ?? 0 }}</p>
          </div>
          <div class="rounded-xl border border-white/5 bg-white/[0.02] p-4">
            <p class="text-xs text-neutral-500">等待/上传中</p>
            <p class="mt-2 text-xl text-amber-200">
              {{ (overview?.stats.pending ?? 0) + (overview?.stats.uploading ?? 0) }}
            </p>
          </div>
          <div class="rounded-xl border border-white/5 bg-white/[0.02] p-4">
            <p class="text-xs text-neutral-500">失败</p>
            <p class="mt-2 text-xl text-rose-200">{{ overview?.stats.failed ?? 0 }}</p>
          </div>
        </div>

        <div class="mt-5 grid gap-3 text-xs text-neutral-400 sm:grid-cols-2">
          <p>本地路径：<span class="text-neutral-200">{{ overview?.settings.localUploadPath }}</span></p>
          <p>
            CDN 前缀：
            <span class="text-neutral-200">{{ overview?.settings.cdnBaseUrl || '未设置' }}</span>
          </p>
          <p>存储模式：{{ overview?.settings.storageMode }}</p>
          <p>请求方式：{{ overview?.settings.deliveryMode === 'cdn' ? 'CDN' : '站点' }}</p>
        </div>

        <p
          v-if="!overview?.settings.r2Configured"
          class="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200"
        >
          尚未配置 R2 连接信息，请先在「设置 → 媒体存储」中填写并保存。
        </p>
        <p
          v-else-if="overview?.settings.storageMode === 'local'"
          class="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200"
        >
          当前为仅本地模式。迁移前请把存储模式切换为「本地 + 云端」或「云端」。
        </p>

        <div v-if="job" class="mt-6 space-y-3">
          <div class="flex items-center justify-between text-xs text-neutral-400">
            <span>图片进度 {{ job.completed }} / {{ job.total }}</span>
            <span>{{ progress }}%</span>
          </div>
          <div class="h-2 overflow-hidden rounded-full bg-white/5">
            <div class="h-full rounded-full bg-sky-400 transition-all" :style="{ width: `${progress}%` }" />
          </div>
          <div class="flex items-center justify-between text-xs text-neutral-500">
            <span>{{ formatBytes(job.completedBytes) }} / {{ formatBytes(job.totalBytes) }}</span>
            <span>失败 {{ job.failed }}</span>
          </div>
          <div class="h-1 overflow-hidden rounded-full bg-white/5">
            <div class="h-full rounded-full bg-emerald-400/70" :style="{ width: `${byteProgress}%` }" />
          </div>
          <p v-if="job.lastError" class="text-xs text-rose-300">{{ job.lastError }}</p>
        </div>

        <div class="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            class="rounded-xl bg-sky-500 px-4 py-2 text-xs font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-40"
            :disabled="busy || !canStart"
            @click="start"
          >
            开始迁移
          </button>
          <button
            v-if="job?.status === 'running'"
            type="button"
            class="rounded-xl border border-white/10 px-4 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-40"
            :disabled="busy"
            @click="action('pause')"
          >
            暂停
          </button>
          <button
            v-if="job?.status === 'paused'"
            type="button"
            class="rounded-xl border border-sky-400/30 px-4 py-2 text-xs text-sky-200 hover:bg-sky-500/10 disabled:opacity-40"
            :disabled="busy"
            @click="action('resume')"
          >
            继续
          </button>
          <button
            v-if="job && !['completed', 'failed', 'cancelled'].includes(job.status)"
            type="button"
            class="rounded-xl border border-white/10 px-4 py-2 text-xs text-neutral-400 hover:text-rose-200 disabled:opacity-40"
            :disabled="busy"
            @click="action('cancel')"
          >
            取消
          </button>
        </div>
        <p v-if="message" class="mt-3 text-xs text-neutral-400">{{ message }}</p>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-sm text-neutral-200">已删除提示词图片清理</h2>
            <p class="mt-1 text-xs text-neutral-500">
              清理删除超过 24 小时的提示词关联图片，同时删除本地文件和 R2 原图及全部尺寸变体。
            </p>
          </div>
          <span class="rounded-full bg-white/5 px-2.5 py-1 text-xs text-neutral-400">
            {{ overview?.deletedPrompts ?? 0 }} 条待清理
          </span>
        </div>

        <p class="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/5 px-4 py-3 text-xs text-rose-200">
          仅处理软删除超过 24 小时的提示词。若之后恢复这些提示词，图片将不可用；未被其他提示词引用的图片会被永久删除。
        </p>

        <button
          type="button"
          class="mt-4 rounded-xl border border-rose-400/30 px-4 py-2 text-xs text-rose-200 hover:bg-rose-500/10 disabled:opacity-40"
          :disabled="cleaning || (overview?.deletedPrompts ?? 0) === 0"
          @click="purgeDeleted"
        >
          {{ cleaning ? '清理中…' : '清理已超时提示词图片' }}
        </button>
      </section>
    </div>
  </AdminLayout>
</template>
