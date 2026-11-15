<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { Tag } from '../types';

const q = ref('');
const tags = ref<Tag[]>([]);
const loading = ref(false);
const nameZh = ref('');
const nameEn = ref('');
const category = ref('');
const editingId = ref<string | null>(null);
const editName = ref('');
const editNameEn = ref('');
const editCategory = ref('');
const editStatus = ref<'active' | 'hidden'>('active');
const mergeSource = ref('');
const mergeTarget = ref('');
const message = ref('');
let timer: number | undefined;

const source = computed(() => tags.value.find((tag) => tag.id === mergeSource.value) ?? null);
const target = computed(() => tags.value.find((tag) => tag.id === mergeTarget.value) ?? null);

async function load(): Promise<void> {
  loading.value = true;
  try {
    tags.value = (await adminApi.tags(q.value || undefined)).data;
  } finally {
    loading.value = false;
  }
}

async function create(): Promise<void> {
  if (!nameZh.value.trim()) return;
  try {
    await adminApi.createTag({
      nameZh: nameZh.value.trim(),
      nameEn: nameEn.value.trim() || null,
      category: category.value.trim() || null,
    });
    nameZh.value = '';
    nameEn.value = '';
    category.value = '';
    message.value = '标签已创建';
    await load();
  } catch {
    message.value = '创建失败（可能已存在）';
  }
}

function startEdit(tag: Tag): void {
  editingId.value = tag.id;
  editName.value = tag.nameZh;
  editNameEn.value = tag.nameEn ?? '';
  editCategory.value = tag.category ?? '';
  editStatus.value = tag.status;
}

async function saveEdit(tag: Tag): Promise<void> {
  try {
    await adminApi.updateTag(tag.id, {
      nameZh: editName.value.trim() || tag.nameZh,
      nameEn: editNameEn.value.trim() || null,
      category: editCategory.value.trim() || null,
      status: editStatus.value,
    });
    editingId.value = null;
    message.value = '标签已更新';
    await load();
  } catch {
    message.value = '更新失败';
  }
}

async function merge(): Promise<void> {
  if (!source.value || !target.value) return;
  const confirmed = window.confirm(
    `确认将「${source.value.nameZh}${source.value.nameEn ? ` / ${source.value.nameEn}` : ''}」合并到「${target.value.nameZh}${target.value.nameEn ? ` / ${target.value.nameEn}` : ''}」？\n` +
      `来源使用数 ${source.value.usageCount}，目标使用数 ${target.value.usageCount}。合并后来源将隐藏。`,
  );
  if (!confirmed) return;

  try {
    await adminApi.mergeTags(source.value.id, target.value.id);
    mergeSource.value = '';
    mergeTarget.value = '';
    message.value = '已合并';
    await load();
  } catch {
    message.value = '合并失败';
  }
}

onMounted(() => void load());

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void load(), 300);
});

onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <AdminLayout>
    <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_30rem]">
      <div>
        <input
          v-model="q"
          type="search"
          placeholder="搜索标签…"
          class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
      </div>
      <div class="flex flex-wrap gap-2">
        <input
          v-model="nameZh"
          placeholder="中文名"
          class="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-600"
        />
        <input
          v-model="nameEn"
          placeholder="English name"
          class="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-600"
        />
        <input
          v-model="category"
          placeholder="分类"
          class="w-24 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-600"
        />
        <button
          type="button"
          class="rounded-xl bg-sky-500 px-3 py-2 text-sm font-medium text-neutral-950"
          @click="create"
        >
          新建
        </button>
      </div>
    </div>

    <p class="mt-2 text-xs text-neutral-500">
      用户输入的中/英文标签会汇总到这里；请补充中文名/英文名，或合并重复标签。网站和插件会按当前语言自动显示对应名称。
    </p>

    <p v-if="message" class="mt-3 text-xs text-neutral-400">{{ message }}</p>

    <div class="mt-4 overflow-hidden rounded-2xl border border-white/10">
      <table class="w-full text-left text-sm">
        <thead class="bg-white/[0.03] text-xs text-neutral-500">
          <tr>
            <th class="px-4 py-3">名称（中 / 英）</th>
            <th class="px-4 py-3">Slug</th>
            <th class="px-4 py-3">分类</th>
            <th class="px-4 py-3">使用</th>
            <th class="px-4 py-3">状态</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tag in tags" :key="tag.id" class="border-t border-white/5">
            <td class="px-4 py-2">
              <div v-if="editingId === tag.id" class="space-y-1">
                <input
                  v-model="editName"
                  placeholder="中文名"
                  class="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-sm text-neutral-200"
                />
                <input
                  v-model="editNameEn"
                  placeholder="English name"
                  class="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-sm text-neutral-200"
                />
              </div>
              <div v-else class="space-y-0.5">
                <p class="text-neutral-200">{{ tag.nameZh }}</p>
                <p class="text-xs text-neutral-500">{{ tag.nameEn || '未填写英文名' }}</p>
              </div>
            </td>
            <td class="px-4 py-2 font-mono text-xs text-neutral-500">{{ tag.slug }}</td>
            <td class="px-4 py-2">
              <input
                v-if="editingId === tag.id"
                v-model="editCategory"
                class="w-28 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-neutral-200"
              />
              <span v-else class="text-neutral-500">{{ tag.category ?? '—' }}</span>
            </td>
            <td class="px-4 py-2 text-neutral-400">{{ tag.usageCount }}</td>
            <td class="px-4 py-2">
              <select
                v-if="editingId === tag.id"
                v-model="editStatus"
                class="rounded-lg border border-white/10 bg-neutral-900 px-2 py-1 text-xs text-neutral-300"
              >
                <option value="active">显示</option>
                <option value="hidden">隐藏</option>
              </select>
              <span
                v-else
                class="rounded-full px-2 py-0.5 text-[10px]"
                :class="
                  tag.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-white/5 text-neutral-500'
                "
              >
                {{ tag.status === 'active' ? '显示' : '隐藏' }}
              </span>
            </td>
            <td class="px-4 py-2 text-right">
              <button
                v-if="editingId === tag.id"
                type="button"
                class="text-xs text-sky-300"
                @click="saveEdit(tag)"
              >
                保存
              </button>
              <button
                v-else
                type="button"
                class="text-xs text-neutral-400 hover:text-neutral-200"
                @click="startEdit(tag)"
              >
                编辑
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <section class="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <h2 class="text-sm text-neutral-200">合并标签</h2>
      <p class="mt-1 text-xs text-neutral-500">
        来源标签将被隐藏并并入目标，影响提示词会自动刷新搜索文本。
      </p>
      <div class="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          v-model="mergeSource"
          class="rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-300"
        >
          <option value="">来源标签</option>
          <option v-for="tag in tags" :key="tag.id" :value="tag.id">
            {{ tag.nameZh }}{{ tag.nameEn ? ` / ${tag.nameEn}` : '' }}（{{ tag.usageCount }}）
          </option>
        </select>
        <span class="text-neutral-600">→</span>
        <select
          v-model="mergeTarget"
          class="rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-300"
        >
          <option value="">目标标签</option>
          <option v-for="tag in tags" :key="tag.id" :value="tag.id">
            {{ tag.nameZh }}{{ tag.nameEn ? ` / ${tag.nameEn}` : '' }}（{{ tag.usageCount }}）
          </option>
        </select>
        <button
          type="button"
          class="rounded-xl border border-amber-400/30 px-4 py-2 text-sm text-amber-200 disabled:opacity-40"
          :disabled="!source || !target || source.id === target.id"
          @click="merge"
        >
          合并
        </button>
      </div>
    </section>

    <p v-if="loading" class="mt-3 text-xs text-neutral-500">加载中…</p>
  </AdminLayout>
</template>
