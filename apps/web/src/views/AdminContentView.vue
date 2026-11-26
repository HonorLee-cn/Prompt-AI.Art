<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import AdminPromptDialog from '../components/AdminPromptDialog.vue';
import { adminApi, ApiError } from '../lib/api';
import type { AdminBatchUpdateInput, AdminUser, Prompt, Tag } from '../types';

const q = ref('');
const status = ref('');
const tagOptions = ref<Tag[]>([]);
const selectedTag = ref('');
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
const selectedIds = ref<string[]>([]);
const notice = ref('');
const batchOpen = ref(false);
const batchSaving = ref(false);
const batchMessage = ref('');
const userOptions = ref<AdminUser[]>([]);
const batchUserRef = ref<HTMLElement | null>(null);
const batchUserOpen = ref(false);
const batchForm = reactive({
  visibility: '',
  nsfw: '',
  ownerMode: 'keep' as 'keep' | 'change',
  ownerQuery: '',
  ownerId: '',
});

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
const selectedCount = computed(() => selectedIds.value.length);
const allSelected = computed(
  () => items.value.length > 0 && items.value.every((item) => selectedIds.value.includes(item.id)),
);
const filteredBatchUsers = computed(() => {
  const query = batchForm.ownerQuery.trim().toLowerCase();
  if (!query) return userOptions.value;
  return userOptions.value.filter((user) =>
    [user.username, user.email, user.nickname ?? ''].some((value) =>
      value.toLowerCase().includes(query),
    ),
  );
});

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
      tags: selectedTag.value || undefined,
      cursor: cursor ?? undefined,
      limit: 24,
    });
    items.value = page.data;
    nextCursor.value = page.nextCursor;
    selectedIds.value = [];
  } finally {
    loading.value = false;
  }
}

async function loadTagOptions(): Promise<void> {
  try {
    const response = await adminApi.tags();
    tagOptions.value = response.data
      .filter((tag) => tag.status === 'active')
      .sort((a, b) => b.usageCount - a.usageCount || a.nameZh.localeCompare(b.nameZh));
  } catch {
    tagOptions.value = [];
  }
}

function toggleTag(slug: string): void {
  selectedTag.value = selectedTag.value === slug ? '' : slug;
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

function isSelected(id: string): boolean {
  return selectedIds.value.includes(id);
}

function toggleSelect(id: string): void {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id];
}

function selectAll(): void {
  selectedIds.value = items.value.map((item) => item.id);
}

function invertSelection(): void {
  selectedIds.value = items.value
    .filter((item) => !selectedIds.value.includes(item.id))
    .map((item) => item.id);
}

function clearSelection(): void {
  selectedIds.value = [];
}

async function openBatch(): Promise<void> {
  if (selectedCount.value === 0) return;
  batchForm.visibility = '';
  batchForm.nsfw = '';
  batchForm.ownerMode = 'keep';
  batchForm.ownerQuery = '';
  batchForm.ownerId = '';
  batchUserOpen.value = false;
  batchMessage.value = '';
  batchOpen.value = true;
  if (userOptions.value.length === 0) {
    try {
      userOptions.value = (await adminApi.users({ status: 'active', limit: 100 })).data;
    } catch {
      userOptions.value = [];
    }
  }
}

function closeBatch(): void {
  if (batchSaving.value) return;
  batchOpen.value = false;
  batchUserOpen.value = false;
}

async function applyBatch(): Promise<void> {
  batchMessage.value = '';
  const payload: AdminBatchUpdateInput = { ids: [...selectedIds.value] };
  if (batchForm.visibility) payload.visibility = batchForm.visibility as 'public' | 'private';
  if (batchForm.nsfw !== '') payload.nsfwLevel = Number(batchForm.nsfw);
  if (batchForm.ownerMode === 'change') {
    if (batchForm.ownerId === '') {
      batchMessage.value = '请选择要绑定的用户';
      return;
    }
    payload.ownerId = batchForm.ownerId === '__none__' ? null : batchForm.ownerId;
  }
  if (
    payload.visibility === undefined &&
    payload.nsfwLevel === undefined &&
    payload.ownerId === undefined
  ) {
    batchMessage.value = '请至少选择一项要修改的内容';
    return;
  }

  batchSaving.value = true;
  try {
    const result = await adminApi.batchUpdatePrompts(payload);
    notice.value = `已更新 ${result.updated} 条${result.skipped ? `，跳过 ${result.skipped} 条` : ''}`;
    batchOpen.value = false;
    await loadPage(cursorHistory.value[pageIndex.value] ?? null);
  } catch (error) {
    batchMessage.value = error instanceof ApiError ? error.message : '批量设置失败';
  } finally {
    batchSaving.value = false;
  }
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
  const target = event.target;
  if (statusOpen.value && !(target instanceof Node && statusRef.value?.contains(target))) {
    statusOpen.value = false;
  }
  if (batchUserOpen.value && !(target instanceof Node && batchUserRef.value?.contains(target))) {
    batchUserOpen.value = false;
  }
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    statusOpen.value = false;
    batchUserOpen.value = false;
  }
}

onMounted(() => {
  void loadTagOptions();
  void resetPage();
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onDocumentKeyDown);
});

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void resetPage(), 300);
});

watch(status, () => void resetPage());
watch(selectedTag, () => void resetPage());

watch(
  () => batchForm.ownerMode,
  (mode) => {
    if (mode === 'keep') {
      batchForm.ownerQuery = '';
      batchForm.ownerId = '';
      batchUserOpen.value = false;
    }
  },
);

function batchUserLabel(user: AdminUser): string {
  return `${user.nickname || user.username} · ${user.email}`;
}

function onBatchOwnerInput(): void {
  batchForm.ownerId = '';
  batchUserOpen.value = true;
}

function selectBatchUser(user: AdminUser): void {
  batchForm.ownerId = user.id;
  batchForm.ownerQuery = batchUserLabel(user);
  batchUserOpen.value = false;
}

function selectBatchUnbound(): void {
  batchForm.ownerId = '__none__';
  batchForm.ownerQuery = '不绑定（公共提示词）';
  batchUserOpen.value = false;
}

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

    <div
      v-if="tagOptions.length > 0"
      class="mt-3 flex flex-wrap items-center gap-1.5"
    >
      <span class="mr-1 text-[11px] text-neutral-500">标签</span>
      <button
        type="button"
        class="rounded-full border px-2.5 py-1 text-[11px] transition"
        :class="
          selectedTag === ''
            ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
            : 'border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-200'
        "
        @click="selectedTag = ''"
      >
        全部
      </button>
      <button
        v-for="tag in tagOptions"
        :key="tag.id"
        type="button"
        class="max-w-[10rem] truncate rounded-full border px-2.5 py-1 text-[11px] transition"
        :class="
          selectedTag === tag.slug
            ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
            : 'border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-200'
        "
        :title="`${tag.nameZh} · ${tag.usageCount} 条`"
        @click="toggleTag(tag.slug)"
      >
        #{{ tag.nameZh }}
      </button>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
      <span class="mr-1 text-neutral-500">已选 {{ selectedCount }} / {{ items.length }}</span>
      <button
        type="button"
        class="rounded-full border border-white/10 px-3 py-1.5 text-neutral-400 transition hover:border-white/25 hover:text-neutral-200 disabled:opacity-30"
        :disabled="items.length === 0 || allSelected"
        @click="selectAll"
      >
        全选本页
      </button>
      <button
        type="button"
        class="rounded-full border border-white/10 px-3 py-1.5 text-neutral-400 transition hover:border-white/25 hover:text-neutral-200 disabled:opacity-30"
        :disabled="items.length === 0"
        @click="invertSelection"
      >
        反选
      </button>
      <button
        type="button"
        class="rounded-full border border-white/10 px-3 py-1.5 text-neutral-400 transition hover:border-white/25 hover:text-neutral-200 disabled:opacity-30"
        :disabled="selectedCount === 0"
        @click="clearSelection"
      >
        清空
      </button>
      <button
        type="button"
        class="ml-auto rounded-full bg-sky-500 px-5 py-1.5 font-medium text-neutral-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-30"
        :disabled="selectedCount === 0"
        @click="openBatch"
      >
        批量设置
      </button>
    </div>
    <p v-if="notice" class="mt-2 text-xs text-emerald-300">{{ notice }}</p>

    <div class="mt-4">
      <div
        v-if="loading && items.length === 0"
        class="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
      >
        <div
          v-for="index in 14"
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

      <div
        v-else
        class="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
      >
        <div
          v-for="item in items"
          :key="item.id"
          role="button"
          tabindex="0"
          class="group relative cursor-pointer overflow-hidden rounded-xl border bg-white/[0.02] text-left transition hover:border-sky-400/30 hover:bg-white/[0.04]"
          :class="
            isSelected(item.id)
              ? 'border-sky-400/70 ring-2 ring-sky-400/30'
              : 'border-white/10'
          "
          @click="openPrompt(item)"
          @keydown.enter="openPrompt(item)"
          @keydown.space.prevent="openPrompt(item)"
        >
          <button
            type="button"
            class="absolute left-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-md border transition"
            :class="
              isSelected(item.id)
                ? 'border-sky-300 bg-sky-500 text-neutral-950'
                : 'border-white/50 bg-black/40 text-transparent hover:border-white'
            "
            :aria-label="isSelected(item.id) ? '取消选择' : '选择'"
            @click.stop="toggleSelect(item.id)"
          >
            <svg
              v-if="isSelected(item.id)"
              viewBox="0 0 24 24"
              class="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m5 12 4 4L19 6" />
            </svg>
          </button>

          <div class="relative aspect-[4/5] overflow-hidden bg-black/30">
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
              class="absolute right-1.5 top-1.5 rounded-full border border-black/20 bg-black/55 px-1.5 py-0.5 text-[9px] text-neutral-100 backdrop-blur-sm"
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
          <div class="p-2">
            <p class="truncate text-xs text-neutral-200">
              {{ item.title || item.titleEn || item.promptZh || '未命名' }}
            </p>
            <p class="mt-0.5 truncate text-[10px] text-neutral-500">
              {{ item.author.nickname || item.author.username }}
            </p>
          </div>
        </div>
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

    <Teleport to="body">
      <div
        v-if="batchOpen"
        v-backdrop-close="closeBatch"
        class="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      >
        <div class="w-full max-w-md rounded-2xl border border-white/10 bg-[#101010] p-5 shadow-2xl">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-base font-medium text-neutral-100">批量设置</h2>
              <p class="mt-1 text-xs text-neutral-500">已选 {{ selectedCount }} 条内容</p>
            </div>
            <button
              type="button"
              class="text-neutral-500 transition hover:text-neutral-200"
              aria-label="关闭"
              @click="closeBatch"
            >
              ✕
            </button>
          </div>

          <div class="mt-5 space-y-4">
            <label class="block text-xs text-neutral-400">
              公开状态
              <select
                v-model="batchForm.visibility"
                class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              >
                <option value="">不修改</option>
                <option value="public">公开（直接审核通过）</option>
                <option value="private">非公开（下架）</option>
              </select>
            </label>
            <label class="block text-xs text-neutral-400">
              NSFW 标签
              <select
                v-model="batchForm.nsfw"
                class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              >
                <option value="">不修改</option>
                <option value="0">安全</option>
                <option value="1">暧昧</option>
                <option value="2">NSFW</option>
              </select>
            </label>
            <div class="space-y-2">
              <label class="block text-xs text-neutral-400">
                绑定用户
                <select
                  v-model="batchForm.ownerMode"
                  class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
                >
                  <option value="keep">不修改</option>
                  <option value="change">修改</option>
                </select>
              </label>
              <template v-if="batchForm.ownerMode === 'change'">
                <div ref="batchUserRef" class="relative">
                  <input
                    v-model="batchForm.ownerQuery"
                    type="search"
                    placeholder="输入用户名 / 邮箱筛选"
                    autocomplete="off"
                    class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
                    @focus="batchUserOpen = true"
                    @input="onBatchOwnerInput"
                  />
                  <div
                    v-if="batchUserOpen"
                    class="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-neutral-900 p-1 shadow-2xl"
                  >
                    <button
                      type="button"
                      class="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-neutral-300 transition hover:bg-white/5"
                      @click="selectBatchUnbound"
                    >
                      不绑定（公共提示词）
                    </button>
                    <button
                      v-for="user in filteredBatchUsers"
                      :key="user.id"
                      type="button"
                      class="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs text-neutral-300 transition hover:bg-white/5"
                      @click="selectBatchUser(user)"
                    >
                      <span class="truncate">{{ user.nickname || user.username }}</span>
                      <span class="truncate text-[10px] text-neutral-500">{{ user.email }}</span>
                    </button>
                    <p
                      v-if="batchForm.ownerQuery && filteredBatchUsers.length === 0"
                      class="px-3 py-2 text-[11px] text-neutral-500"
                    >
                      没有匹配用户
                    </p>
                  </div>
                </div>
                <p v-if="batchForm.ownerId === ''" class="text-[11px] text-neutral-500">
                  请选择用户，或选择不绑定。
                </p>
              </template>
            </div>
            <p class="text-[11px] leading-relaxed text-neutral-500">
              公开会直接审核通过；非公开会强制下架。已删除或已封禁内容会被跳过。
            </p>
            <p v-if="batchMessage" class="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {{ batchMessage }}
            </p>
            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                class="rounded-full border border-white/10 px-4 py-2 text-xs text-neutral-400"
                @click="closeBatch"
              >
                取消
              </button>
              <button
                type="button"
                class="rounded-full bg-sky-500 px-5 py-2 text-xs font-medium text-neutral-950 disabled:opacity-50"
                :disabled="batchSaving"
                @click="applyBatch"
              >
                {{ batchSaving ? '处理中…' : '确认设置' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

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
