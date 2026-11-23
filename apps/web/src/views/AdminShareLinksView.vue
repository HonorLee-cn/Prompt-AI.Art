<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { AdminShareLink } from '../types';

const links = ref<AdminShareLink[]>([]);
const loading = ref(true);
const saving = ref(false);
const modalOpen = ref(false);
const editingId = ref<string | null>(null);
const message = ref('');
const error = ref('');
const dragId = ref<string | null>(null);
const dragOverId = ref<string | null>(null);

const form = ref({
  url: '',
  title: '',
  description: '',
  tagsText: '',
  active: true,
  recommended: false,
});

function resetForm(): void {
  form.value = {
    url: '',
    title: '',
    description: '',
    tagsText: '',
    active: true,
    recommended: false,
  };
  editingId.value = null;
}

function openCreate(): void {
  resetForm();
  modalOpen.value = true;
  error.value = '';
}

function openEdit(link: AdminShareLink): void {
  editingId.value = link.id;
  form.value = {
    url: link.url,
    title: link.title,
    description: link.description,
    tagsText: link.tags.join(', '),
    active: link.active,
    recommended: link.recommended,
  };
  modalOpen.value = true;
  error.value = '';
}

function closeModal(): void {
  modalOpen.value = false;
  error.value = '';
}

function parseTags(): string[] {
  return form.value.tagsText
    .split(/[,，]/)
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter(Boolean);
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    links.value = (await adminApi.shareLinks()).links;
  } catch {
    message.value = '加载分享链接失败';
  } finally {
    loading.value = false;
  }
}

async function save(): Promise<void> {
  const url = form.value.url.trim();
  if (!url) {
    error.value = '请填写链接地址';
    return;
  }

  saving.value = true;
  error.value = '';
  try {
    const payload = {
      url,
      title: form.value.title.trim() || undefined,
      description: form.value.description.trim(),
      tags: parseTags(),
      active: form.value.active,
      recommended: form.value.recommended,
    };
    if (editingId.value) {
      await adminApi.updateShareLink(editingId.value, payload);
      message.value = '分享链接已更新';
    } else {
      await adminApi.createShareLink(payload);
      message.value = '分享链接已添加';
    }
    modalOpen.value = false;
    resetForm();
    await load();
  } catch (err) {
    error.value = err instanceof Error ? err.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

function onDragStart(id: string): void {
  dragId.value = id;
}

function onDrop(targetId: string): void {
  const sourceId = dragId.value;
  dragId.value = null;
  dragOverId.value = null;
  if (!sourceId || sourceId === targetId) return;

  const current = [...links.value];
  const from = current.findIndex((link) => link.id === sourceId);
  const to = current.findIndex((link) => link.id === targetId);
  if (from < 0 || to < 0) return;

  const [moved] = current.splice(from, 1);
  if (!moved) return;
  current.splice(to, 0, moved);
  links.value = current;

  void adminApi
    .reorderShareLinks(current.map((link) => link.id))
    .then((response) => {
      links.value = response.links;
      message.value = '排序已更新';
    })
    .catch(() => {
      message.value = '排序更新失败';
      void load();
    });
}

async function toggleActive(link: AdminShareLink): Promise<void> {
  try {
    await adminApi.updateShareLink(link.id, { active: !link.active });
    link.active = !link.active;
  } catch {
    message.value = '状态更新失败';
  }
}

async function remove(link: AdminShareLink): Promise<void> {
  if (!window.confirm(`确认删除「${link.title}」？`)) return;
  try {
    await adminApi.deleteShareLink(link.id);
    message.value = '分享链接已删除';
    await load();
  } catch {
    message.value = '删除失败';
  }
}

function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./i, '');
  } catch {
    return raw;
  }
}

function initialOf(link: AdminShareLink): string {
  return (link.title.trim() || hostOf(link.url)).slice(0, 1).toUpperCase() || '?';
}

onMounted(() => void load());
</script>

<template>
  <AdminLayout>
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 class="text-xl font-semibold text-neutral-100">分享链接</h2>
        <p class="mt-1 text-xs text-neutral-500">
          管理前台的「站长分享」页面。标签为独立标签，不会进入图档标签库。
        </p>
      </div>
      <button
        type="button"
        class="rounded-full bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 transition hover:bg-sky-400"
        @click="openCreate"
      >
        + 添加链接
      </button>
    </div>

    <p v-if="message" class="mt-4 rounded-xl border border-sky-400/15 bg-sky-400/5 px-3 py-2 text-xs text-sky-200">
      {{ message }}
    </p>

    <div v-if="loading" class="mt-6 space-y-3">
      <div v-for="index in 3" :key="index" class="h-24 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]" />
    </div>

    <div v-else-if="links.length === 0" class="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-14 text-center">
      <p class="text-neutral-300">还没有分享链接</p>
      <p class="mt-2 text-sm text-neutral-600">点击右上角「添加链接」开始收录。</p>
    </div>

    <div v-else class="mt-6 space-y-3">
      <article
        v-for="link in links"
        :key="link.id"
        class="flex flex-col gap-4 rounded-2xl border bg-white/[0.025] p-4 transition-colors sm:flex-row sm:items-start"
        :class="[
          link.active ? '' : 'opacity-55',
          dragOverId === link.id ? 'border-sky-400/60' : 'border-white/10',
        ]"
        @dragover.prevent="dragOverId = link.id"
        @dragleave="dragOverId = null"
        @drop.prevent="onDrop(link.id)"
      >
        <span
          class="mt-1 cursor-grab select-none text-lg leading-none text-neutral-600 hover:text-neutral-300"
          draggable="true"
          title="拖动排序"
          @dragstart="onDragStart(link.id)"
          @dragend="dragId = null; dragOverId = null"
        >≡</span>
        <span class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-neutral-950/70 text-sm font-semibold text-sky-200">
          <img
            v-if="link.faviconUrl"
            :src="link.faviconUrl"
            alt=""
            class="h-7 w-7 object-contain"
            loading="lazy"
            referrerpolicy="no-referrer"
          />
          <span v-else>{{ initialOf(link) }}</span>
        </span>

        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="truncate text-sm font-medium text-neutral-100">{{ link.title }}</h3>
            <span
              class="rounded-full px-2 py-0.5 text-[10px]"
              :class="link.active ? 'bg-emerald-500/10 text-emerald-300' : 'bg-neutral-500/10 text-neutral-500'"
            >
              {{ link.active ? '展示中' : '已隐藏' }}
            </span>
            <span v-if="link.recommended" class="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">
              推荐
            </span>
          </div>
          <a :href="link.url" target="_blank" rel="noopener noreferrer" class="mt-1 block truncate text-xs text-sky-300/70 hover:text-sky-200">
            {{ hostOf(link.url) }}
          </a>
          <p v-if="link.description" class="mt-2 line-clamp-2 whitespace-pre-line text-xs leading-5 text-neutral-500">
            {{ link.description }}
          </p>
          <div v-if="link.tags.length > 0" class="mt-2 flex flex-wrap gap-1.5">
            <span v-for="tag in link.tags" :key="tag" class="rounded-full bg-white/[0.04] px-2 py-0.5 text-[10px] text-neutral-500">
              #{{ tag }}
            </span>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <button type="button" class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-200" @click="toggleActive(link)">
            {{ link.active ? '隐藏' : '展示' }}
          </button>
          <button type="button" class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-200" @click="openEdit(link)">
            编辑
          </button>
          <button type="button" class="rounded-full border border-rose-900/60 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-950/60" @click="remove(link)">
            删除
          </button>
        </div>
      </article>
    </div>

    <Teleport to="body">
      <div
        v-if="modalOpen"
        class="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:items-center"
        v-backdrop-close="closeModal"
      >
        <form
          class="my-8 w-full max-w-xl rounded-2xl border border-white/10 bg-neutral-950 p-5 shadow-2xl"
          @submit.prevent="save"
        >
          <div class="flex items-center justify-between gap-6">
            <div>
              <h3 class="text-lg font-medium text-neutral-100">{{ editingId ? '编辑分享链接' : '添加分享链接' }}</h3>
              <p class="mt-1 text-xs text-neutral-500">保存时会自动获取网站标题和 favicon。</p>
            </div>
            <button type="button" class="text-xl text-neutral-500 hover:text-neutral-200" @click="closeModal">×</button>
          </div>

          <div class="mt-5 space-y-3">
            <label class="block space-y-1.5 text-xs text-neutral-500">
              链接地址
              <input
                v-model="form.url"
                required
                placeholder="https://example.com"
                class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </label>

            <label class="block space-y-1.5 text-xs text-neutral-500">
              标题（留空自动获取）
              <input
                v-model="form.title"
                placeholder="例如：Stable Diffusion 工具站"
                class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
              <span class="block text-[11px] text-neutral-600">
                留空或保持域名时，保存会尝试重新从网页获取标题。
              </span>
            </label>

            <label class="block space-y-1.5 text-xs text-neutral-500">
              说明
              <textarea
                v-model="form.description"
                rows="4"
                placeholder="这个网站/工具是做什么的…"
                class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </label>

            <label class="block space-y-1.5 text-xs text-neutral-500">
              标签
              <input
                v-model="form.tagsText"
                placeholder="工具, 灵感, 素材（逗号分隔）"
                class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
              <span class="block text-[11px] text-neutral-600">独立标签，不会影响图档标签库。</span>
            </label>

            <div class="flex flex-wrap gap-5">
              <label class="flex items-center gap-2 text-xs text-neutral-400">
                <input v-model="form.active" type="checkbox" class="h-4 w-4 rounded border-white/20 bg-white/5" />
                在前台展示
              </label>
              <label class="flex items-center gap-2 text-xs text-neutral-400">
                <input v-model="form.recommended" type="checkbox" class="h-4 w-4 rounded border-white/20 bg-white/5" />
                推荐链接
              </label>
            </div>
          </div>

          <p v-if="error" class="mt-3 text-xs text-rose-300">{{ error }}</p>

          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-400" @click="closeModal">
              取消
            </button>
            <button
              type="submit"
              :disabled="saving"
              class="rounded-full bg-sky-500 px-5 py-2 text-sm font-medium text-neutral-950 disabled:opacity-50"
            >
              {{ saving ? '保存中…' : '保存' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>
  </AdminLayout>
</template>
