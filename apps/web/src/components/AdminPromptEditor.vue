<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { adminApi, api } from '../lib/api';
import type { Prompt, PromptRevision } from '../types';

const props = defineProps<{ prompt: Prompt }>();
const emit = defineEmits<{ updated: [Prompt] }>();

interface EditorMedia {
  id: string;
  url: string;
}

const form = reactive({
  title: '',
  promptZh: '',
  promptEn: '',
  negativePrompt: '',
  nsfwLevel: 0,
  adminNsfwLevel: '' as '' | 0 | 1 | 2,
  tagsText: '',
  reviewNote: '',
  featured: false,
});
const media = ref<EditorMedia[]>([]);
const revisions = ref<PromptRevision[]>([]);
const saving = ref(false);
const uploading = ref(false);
const message = ref('');
const fileInput = ref<HTMLInputElement | null>(null);

const status = computed(() => {
  if (props.prompt.deletedAt) return '已删除';
  if (props.prompt.review?.blockedAt) return '已下架';
  if (props.prompt.review?.status === 'pending') return '待审核';
  if (props.prompt.isPublic) return '已公开';
  if (props.prompt.review?.status === 'approved') return '已隐藏';
  return '私有';
});

const previous = computed(() => revisions.value[1]?.snapshot ?? null);

function changed(field: string, value: unknown): boolean {
  if (!previous.value) return false;
  return JSON.stringify(previous.value[field] ?? null) !== JSON.stringify(value ?? null);
}

function hydrate(prompt: Prompt): void {
  form.title = prompt.title ?? '';
  form.promptZh = prompt.promptZh ?? '';
  form.promptEn = prompt.promptEn ?? '';
  form.negativePrompt = prompt.negativePrompt ?? '';
  form.nsfwLevel = prompt.nsfwLevel;
  form.adminNsfwLevel = (prompt.review?.adminNsfwLevel ?? '') as '' | 0 | 1 | 2;
  form.tagsText = prompt.tags.map((tag) => tag.nameZh).join(', ');
  form.reviewNote = prompt.review?.note ?? '';
  form.featured = prompt.featured;
  media.value = prompt.media.map((item) => ({
    id: item.id,
    url: item.variants['m'] ?? item.variants['s'] ?? item.url,
  }));
}

async function loadRevisions(): Promise<void> {
  try {
    revisions.value = (await api.getRevisions(props.prompt.id)).data;
  } catch {
    revisions.value = [];
  }
}

function body(): Record<string, unknown> {
  return {
    title: form.title.trim() || null,
    promptZh: form.promptZh.trim() || null,
    promptEn: form.promptEn.trim() || null,
    negativePrompt: form.negativePrompt.trim() || null,
    nsfwLevel: Number(form.nsfwLevel),
    adminNsfwLevel: form.adminNsfwLevel === '' ? null : Number(form.adminNsfwLevel),
    tags: form.tagsText
      .split(/[,，]/)
      .map((value) => value.trim())
      .filter(Boolean),
    mediaIds: media.value.map((item) => item.id),
    reviewNote: form.reviewNote.trim() || null,
    featured: form.featured,
  };
}

async function save(publish: boolean): Promise<void> {
  saving.value = true;
  message.value = '';
  try {
    const response = await adminApi.updatePrompt(props.prompt.id, {
      ...body(),
      ...(publish ? { publish: true } : {}),
    });
    message.value = publish ? '已保存并公开' : '已保存';
    hydrate(response.prompt);
    await loadRevisions();
    emit('updated', response.prompt);
  } catch {
    message.value = '保存失败';
  } finally {
    saving.value = false;
  }
}

async function block(): Promise<void> {
  const reason = window.prompt('下架原因', '管理员下架');
  if (!reason?.trim()) return;

  try {
    const response = await adminApi.blockPrompt(props.prompt.id, reason.trim());
    message.value = '已下架';
    emit('updated', response.prompt);
  } catch {
    message.value = '操作失败';
  }
}

async function unblock(): Promise<void> {
  try {
    const response = await adminApi.unblockPrompt(props.prompt.id);
    message.value = '已解封';
    emit('updated', response.prompt);
  } catch {
    message.value = '操作失败';
  }
}

async function remove(): Promise<void> {
  if (!window.confirm('确认软删除这条内容？')) return;

  try {
    const response = await adminApi.deletePrompt(props.prompt.id);
    message.value = '已软删除';
    emit('updated', response.prompt);
  } catch {
    message.value = '操作失败';
  }
}

async function restore(): Promise<void> {
  try {
    const response = await adminApi.restorePrompt(props.prompt.id);
    message.value = '已恢复';
    emit('updated', response.prompt);
  } catch {
    message.value = '操作失败';
  }
}

async function onFiles(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  uploading.value = true;

  try {
    for (const file of files) {
      if (media.value.length >= 9) break;
      const uploaded = await api.uploadMedia(file);
      media.value.push({
        id: uploaded.id,
        url: uploaded.variants['m'] ?? uploaded.variants['s'] ?? uploaded.url,
      });
    }
  } finally {
    uploading.value = false;
  }
}

function moveMedia(index: number, delta: number): void {
  const target = index + delta;
  if (target < 0 || target >= media.value.length) return;
  const copy = [...media.value];
  const [item] = copy.splice(index, 1);
  if (!item) return;
  copy.splice(target, 0, item);
  media.value = copy;
}

watch(
  () => props.prompt.id,
  () => {
    hydrate(props.prompt);
    void loadRevisions();
  },
);

onMounted(() => {
  hydrate(props.prompt);
  void loadRevisions();
});
</script>

<template>
  <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-xs text-neutral-500">当前状态</p>
        <p class="text-sm text-neutral-200">{{ status }}</p>
      </div>
      <div class="flex flex-wrap gap-2 text-xs">
        <button
          v-if="!prompt.deletedAt"
          type="button"
          class="rounded-full bg-sky-500 px-3 py-1.5 font-medium text-neutral-950 disabled:opacity-50"
          :disabled="saving"
          @click="save(false)"
        >
          保存
        </button>
        <button
          v-if="!prompt.deletedAt"
          type="button"
          class="rounded-full bg-emerald-500 px-3 py-1.5 font-medium text-neutral-950 disabled:opacity-50"
          :disabled="saving"
          @click="save(true)"
        >
          保存并公开
        </button>
        <button
          v-if="!prompt.deletedAt && !prompt.review?.blockedAt"
          type="button"
          class="rounded-full border border-rose-400/30 px-3 py-1.5 text-rose-200"
          @click="block"
        >
          下架
        </button>
        <button
          v-if="prompt.review?.blockedAt"
          type="button"
          class="rounded-full border border-emerald-400/30 px-3 py-1.5 text-emerald-200"
          @click="unblock"
        >
          解封
        </button>
        <button
          v-if="!prompt.deletedAt"
          type="button"
          class="rounded-full border border-white/10 px-3 py-1.5 text-neutral-400"
          @click="remove"
        >
          软删除
        </button>
        <button
          v-else
          type="button"
          class="rounded-full border border-sky-400/30 px-3 py-1.5 text-sky-200"
          @click="restore"
        >
          恢复
        </button>
      </div>
    </div>

    <p v-if="message" class="mt-2 text-xs text-neutral-400">{{ message }}</p>

    <div class="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div class="space-y-3">
        <div>
          <label class="text-xs text-neutral-500">标题</label>
          <input
            v-model="form.title"
            class="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('title', form.title || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div>
          <label class="text-xs text-neutral-500">中文提示词</label>
          <textarea
            v-model="form.promptZh"
            rows="3"
            class="mt-1 w-full resize-y rounded-xl border px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('promptZh', form.promptZh || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div>
          <label class="text-xs text-neutral-500">English prompt</label>
          <textarea
            v-model="form.promptEn"
            rows="3"
            class="mt-1 w-full resize-y rounded-xl border px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('promptEn', form.promptEn || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div>
          <label class="text-xs text-neutral-500">反向提示词</label>
          <textarea
            v-model="form.negativePrompt"
            rows="2"
            class="mt-1 w-full resize-y rounded-xl border px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('negativePrompt', form.negativePrompt || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="text-xs text-neutral-500">标签</label>
            <input
              v-model="form.tagsText"
              class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
          <div>
            <label class="text-xs text-neutral-500">审核备注</label>
            <input
              v-model="form.reviewNote"
              class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-3">
          <div>
            <label class="text-xs text-neutral-500">NSFW 等级</label>
            <select
              v-model.number="form.nsfwLevel"
              class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-300"
            >
              <option :value="0">0 · SFW</option>
              <option :value="1">1 · Suggestive</option>
              <option :value="2">2 · NSFW</option>
            </select>
          </div>
          <div>
            <label class="text-xs text-neutral-500">管理员覆盖</label>
            <select
              v-model="form.adminNsfwLevel"
              class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-300"
            >
              <option value="">不覆盖</option>
              <option :value="0">0 · SFW</option>
              <option :value="1">1 · Suggestive</option>
              <option :value="2">2 · NSFW</option>
            </select>
          </div>
          <label class="flex items-end gap-2 pb-2 text-xs text-neutral-400">
            <input v-model="form.featured" type="checkbox" class="accent-sky-400" />
            推荐
          </label>
        </div>

        <div
          v-if="previous"
          class="rounded-xl border border-amber-400/20 bg-amber-500/5 p-3 text-xs text-amber-100/80"
        >
          <p class="font-medium">与上一版本差异</p>
          <p class="mt-1">
            {{
              [
                changed('title', form.title || null) ? '标题' : '',
                changed('promptZh', form.promptZh || null) ? '中文' : '',
                changed('promptEn', form.promptEn || null) ? '英文' : '',
                changed('negativePrompt', form.negativePrompt || null) ? '反向' : '',
                changed('nsfwLevel', Number(form.nsfwLevel)) ? 'NSFW' : '',
              ]
                .filter(Boolean)
                .join(' / ') || '无字段变化'
            }}
          </p>
        </div>
        <p v-else class="text-xs text-neutral-600">首次提交，无历史版本可对比。</p>
      </div>

      <aside class="space-y-3">
        <div class="flex items-center justify-between">
          <p class="text-xs text-neutral-500">图片（第一张为主图）</p>
          <button
            type="button"
            class="text-xs text-sky-300 disabled:opacity-50"
            :disabled="uploading || media.length >= 9"
            @click="fileInput?.click()"
          >
            上传
          </button>
          <input
            ref="fileInput"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="hidden"
            multiple
            @change="onFiles"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="(item, index) in media"
            :key="item.id"
            class="overflow-hidden rounded-xl border border-white/10"
          >
            <img :src="item.url" alt="" class="aspect-square w-full object-cover" />
            <div class="flex items-center justify-between px-1.5 py-1 text-[10px] text-neutral-500">
              <button type="button" :disabled="index === 0" @click="moveMedia(index, -1)">←</button>
              <span v-if="index === 0" class="text-sky-300">主图</span>
              <button type="button" class="text-rose-300" @click="media.splice(index, 1)">
                删
              </button>
              <button
                type="button"
                :disabled="index === media.length - 1"
                @click="moveMedia(index, 1)"
              >
                →
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
