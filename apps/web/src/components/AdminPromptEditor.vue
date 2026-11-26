<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { adminApi, api, ApiError } from '../lib/api';
import TranslateAction from './TranslateAction.vue';
import { localizedTagName, tagSearchText } from '../lib/tagLabel';
import { NEGATIVE_PROMPT_ENABLED } from '../lib/features';
import type {
  MediaRemoteState,
  Prompt,
  PromptRevision,
  Tag,
  TranslationPromptPreview,
  TranslationScope,
  TranslationStreamEvent,
} from '../types';

const props = defineProps<{ prompt: Prompt }>();
const { locale } = useI18n();
const emit = defineEmits<{ updated: [Prompt] }>();

interface EditorMedia {
  id: string;
  url: string;
  remoteState: MediaRemoteState;
  remoteError: string | null;
}

const form = reactive({
  title: '',
  titleEn: '',
  promptZh: '',
  promptEn: '',
  negativePrompt: '',
  negativePromptEn: '',
  nsfwLevel: 0,
  publicVisible: false,
  featured: false,
});
const media = ref<EditorMedia[]>([]);
const availableTags = ref<Tag[]>([]);
const selectedTags = ref<string[]>([]);
const tagFilter = ref('');
const tagDraft = ref('');
const revisions = ref<PromptRevision[]>([]);
const saving = ref(false);
const translatingField = ref('');
const uploading = ref(false);
const message = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
const cloudEnabled = ref(false);
const translationPreviewEnabled = ref(true);
const syncingId = ref<string | null>(null);
const syncTarget = ref<EditorMedia | null>(null);
let refreshTimer: number | undefined;

const previous = computed(() => revisions.value[1]?.snapshot ?? null);

function changed(field: string, value: unknown): boolean {
  if (!previous.value) return false;
  return JSON.stringify(previous.value[field] ?? null) !== JSON.stringify(value ?? null);
}

const tagOptions = computed(() => {
  const map = new Map<string, Tag>();
  for (const tag of availableTags.value) map.set(tag.nameZh, tag);
  for (const name of selectedTags.value) {
    if (!map.has(name)) {
      map.set(name, {
        id: `new:${name}`,
        slug: name,
        nameZh: name,
        nameEn: null,
        category: null,
        status: 'active',
        usageCount: 0,
      });
    }
  }
  return [...map.values()].sort((a, b) =>
    localizedTagName(a, locale.value).localeCompare(localizedTagName(b, locale.value), locale.value),
  );
});

const filteredTags = computed(() => {
  const query = tagFilter.value.trim().toLowerCase();
  if (!query) return tagOptions.value;
  return tagOptions.value.filter((tag) => tagSearchText(tag).includes(query));
});

function hydrate(prompt: Prompt): void {
  form.title = prompt.title ?? '';
  form.titleEn = prompt.titleEn ?? '';
  form.promptZh = prompt.promptZh ?? '';
  form.promptEn = prompt.promptEn ?? '';
  form.negativePrompt = prompt.negativePrompt ?? '';
  form.negativePromptEn = prompt.negativePromptEn ?? '';
  form.nsfwLevel = prompt.nsfwLevel;
  form.publicVisible = prompt.isPublic;
  selectedTags.value = prompt.tags.map((tag) => tag.nameZh);
  tagDraft.value = '';
  tagFilter.value = '';
  form.featured = prompt.featured;
  media.value = prompt.media.map((item) => ({
    id: item.id,
    url: item.variants['m'] ?? item.variants['s'] ?? item.url,
    remoteState: item.remoteState ?? 'none',
    remoteError: item.remoteError ?? null,
  }));
}

async function loadTranslationSettings(): Promise<void> {
  try {
    const response = await adminApi.translationConfig();
    translationPreviewEnabled.value = response.config.preview !== false;
  } catch {
    translationPreviewEnabled.value = true;
  }
}

async function loadCloudSettings(): Promise<void> {
  try {
    const overview = await adminApi.mediaOverview();
    cloudEnabled.value =
      overview.settings.storageMode !== 'local' && overview.settings.r2Configured;
  } catch {
    cloudEnabled.value = false;
  }
}

async function loadTags(): Promise<void> {
  try {
    const response = await adminApi.tags();
    availableTags.value = response.data;
  } catch {
    availableTags.value = [];
  }
}

function displayTagName(name: string): string {
  const tag = tagOptions.value.find((item) => item.nameZh === name);
  return tag ? localizedTagName(tag, locale.value) : name;
}

function toggleTag(name: string): void {
  selectedTags.value = selectedTags.value.includes(name)
    ? selectedTags.value.filter((item) => item !== name)
    : [...selectedTags.value, name];
}

function addTag(): void {
  const name = tagDraft.value.trim().replace(/^#/, '');
  if (!name) return;
  if (!selectedTags.value.includes(name)) selectedTags.value = [...selectedTags.value, name];
  tagDraft.value = '';
}

function selectAllTags(): void {
  selectedTags.value = [...new Set([...selectedTags.value, ...tagOptions.value.map((tag) => tag.nameZh)])];
}

function invertTags(): void {
  const next = new Set(selectedTags.value);
  for (const tag of filteredTags.value) {
    if (next.has(tag.nameZh)) next.delete(tag.nameZh);
    else next.add(tag.nameZh);
  }
  selectedTags.value = [...next];
}

function clearTags(): void {
  selectedTags.value = [];
}

async function loadRevisions(): Promise<void> {
  try {
    revisions.value = (await api.getRevisions(props.prompt.id)).data;
  } catch {
    revisions.value = [];
  }
}


type BilingualField =
  | 'title'
  | 'titleEn'
  | 'promptZh'
  | 'promptEn'
  | 'negativePrompt'
  | 'negativePromptEn';

interface PendingTranslation {
  source: BilingualField;
  target: BilingualField;
  maxLength?: number;
  text: string;
  from: 'zh' | 'en';
  to: 'zh' | 'en';
  kind: TranslationScope;
  preview: TranslationPromptPreview;
}

const pendingTranslation = ref<PendingTranslation | null>(null);
const previewPayload = computed(() =>
  pendingTranslation.value
    ? JSON.stringify(pendingTranslation.value.preview.requestBody, null, 2)
    : '',
);

interface TranslationProcessState {
  token: number;
  target: BilingualField;
  maxLength?: number;
  kind: TranslationScope;
  text: string;
  status: string;
  thinking: string;
  thinkingOpen: boolean;
  output: string;
  outputOpen: boolean;
  error: string;
  running: boolean;
  done: boolean;
  applied: boolean;
}

const translationProcess = ref<TranslationProcessState | null>(null);
const thinkingScroll = ref<HTMLElement | null>(null);
const outputScroll = ref<HTMLElement | null>(null);
const translationAbort = ref<AbortController | null>(null);
let translationToken = 0;
const translationAutoFill = ref(
  typeof localStorage === 'undefined' || localStorage.getItem('promptai.translation.autoFill') !== '0',
);
const translationProcessTitle = computed(() =>
  translationProcess.value?.kind === 'title' ? '标题翻译' : '提示词翻译',
);

function scrollThinkingToEnd(): void {
  void nextTick(() => {
    const element = thinkingScroll.value;
    if (element && translationProcess.value?.running) {
      element.scrollTop = element.scrollHeight;
    }
  });
}

function scrollOutputToEnd(): void {
  void nextTick(() => {
    const element = outputScroll.value;
    if (element && translationProcess.value?.running) {
      element.scrollTop = element.scrollHeight;
    }
  });
}

async function translateField(
  source: BilingualField,
  target: BilingualField,
  maxLength?: number,
): Promise<void> {
  const text = form[source];
  if (!text.trim() || translatingField.value) return;
  translatingField.value = target;
  message.value = '';
  const sourceLang = source.endsWith('En') ? 'en' : 'zh';
  const targetLang = target.endsWith('En') ? 'en' : 'zh';
  const kind: TranslationScope = target.startsWith('title') ? 'title' : 'prompt';
  if (!translationPreviewEnabled.value) {
    void startTranslation(target, text, sourceLang, targetLang, maxLength, kind);
    return;
  }
  try {
    const response = await adminApi.translationPreview({
      text,
      from: sourceLang,
      to: targetLang,
      kind,
    });
    pendingTranslation.value = {
      source,
      target,
      maxLength,
      text,
      from: sourceLang,
      to: targetLang,
      kind,
      preview: response.preview,
    };
    translatingField.value = '';
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.code === 'AI_NOT_CONFIGURED' || error.code === 'TRANSLATION_UNAVAILABLE')
    ) {
      void startTranslation(target, text, sourceLang, targetLang, maxLength, kind);
      return;
    }
    translatingField.value = '';
    message.value = '生成翻译参数预览失败，请检查翻译配置。';
  }
}

function applyTranslationResult(state: TranslationProcessState): void {
  if (state.applied || !state.output.trim()) return;
  form[state.target] = state.maxLength
    ? state.output.slice(0, state.maxLength)
    : state.output;
  state.applied = true;
}

function finishAutoFill(state: TranslationProcessState): void {
  applyTranslationResult(state);
  message.value = '翻译完成，已自动填入。';
  if (translationProcess.value?.token === state.token) {
    translationProcess.value = null;
    translatingField.value = '';
  }
}

async function startTranslation(
  target: BilingualField,
  text: string,
  from: 'zh' | 'en',
  to: 'zh' | 'en',
  maxLength?: number,
  kind: TranslationScope = 'prompt',
): Promise<boolean> {
  const state = reactive<TranslationProcessState>({
    token: ++translationToken,
    target,
    maxLength,
    kind,
    text,
    status: '正在建立翻译连接…',
    thinking: '',
    thinkingOpen: true,
    output: '',
    outputOpen: true,
    error: '',
    running: true,
    done: false,
    applied: false,
  });
  translationProcess.value = state;
  translatingField.value = target;
  message.value = '';

  const controller = new AbortController();
  translationAbort.value = controller;

  try {
    await adminApi.streamTranslation(
      { text, from, to, kind },
      (event: TranslationStreamEvent) => {
        if (translationProcess.value?.token !== state.token) return;
        if (event.type === 'status') {
          state.status = event.message;
        } else if (event.type === 'thinking') {
          if (!state.thinking) state.status = '模型正在思考…';
          state.thinking += event.text;
          scrollThinkingToEnd();
        } else if (event.type === 'delta') {
          if (state.status === '模型正在思考…') state.status = '正在生成翻译…';
          state.output += event.text;
          scrollOutputToEnd();
        } else if (event.type === 'result') {
          state.output = event.text;
          if (event.thinking) state.thinking = event.thinking;
        } else if (event.type === 'error') {
          state.error = event.message;
          state.status = '翻译失败';
        }
      },
      controller.signal,
    );

    if (translationProcess.value?.token !== state.token) return false;
    if (state.error) return false;
    if (!state.output.trim()) {
      state.error = '翻译接口没有返回结果。';
      state.status = '翻译失败';
      return false;
    }

    state.done = true;
    state.status = '翻译完成';
    if (translationAutoFill.value) {
      finishAutoFill(state);
    } else {
      message.value = '翻译完成，结果未自动填入。';
    }
    return true;
  } catch (error) {
    if (controller.signal.aborted) {
      state.status = '已取消';
      return false;
    }
    state.error = error instanceof ApiError ? error.message : '翻译失败，请检查翻译配置。';
    state.status = '翻译失败';
    return false;
  } finally {
    if (translationProcess.value?.token === state.token) {
      state.running = false;
      translatingField.value = '';
    }
    if (translationAbort.value === controller) translationAbort.value = null;
  }
}

function toggleTranslationAutoFill(): void {
  translationAutoFill.value = !translationAutoFill.value;
  localStorage.setItem(
    'promptai.translation.autoFill',
    translationAutoFill.value ? '1' : '0',
  );
  const state = translationProcess.value;
  if (translationAutoFill.value && state?.done && !state.applied) {
    finishAutoFill(state);
  }
}

function applyProcessTranslation(): void {
  const state = translationProcess.value;
  if (!state) return;
  applyTranslationResult(state);
  if (!state.applied) return;
  message.value = '翻译结果已填入。';
  if (translationProcess.value?.token === state.token) {
    translationProcess.value = null;
    translatingField.value = '';
  }
}

function toggleTranslationThinking(): void {
  const state = translationProcess.value;
  if (state) state.thinkingOpen = !state.thinkingOpen;
}

function toggleTranslationOutput(): void {
  const state = translationProcess.value;
  if (state) state.outputOpen = !state.outputOpen;
}

function closeTranslationProcess(): void {
  translationAbort.value?.abort();
  translationAbort.value = null;
  translationProcess.value = null;
  translatingField.value = '';
}

function cancelPreviewTranslation(): void {
  pendingTranslation.value = null;
  translatingField.value = '';
}

function confirmPreviewTranslation(): void {
  const pending = pendingTranslation.value;
  if (!pending) return;
  pendingTranslation.value = null;
  void startTranslation(
    pending.target,
    pending.text,
    pending.from,
    pending.to,
    pending.maxLength,
    pending.kind,
  );
}

function body(): Record<string, unknown> {
  return {
    title: form.title.trim() || null,
    titleEn: form.titleEn.trim() || null,
    promptZh: form.promptZh.trim() || null,
    promptEn: form.promptEn.trim() || null,
    negativePrompt: form.negativePrompt.trim() || null,
    negativePromptEn: form.negativePromptEn.trim() || null,
    nsfwLevel: Number(form.nsfwLevel),
    adminNsfwLevel: null,
    tags: selectedTags.value,
    mediaIds: media.value.map((item) => item.id),
    featured: form.featured,
  };
}

async function save(): Promise<void> {
  saving.value = true;
  message.value = '';
  try {
    const shouldPublish = form.publicVisible;
    const response = await adminApi.updatePrompt(props.prompt.id, {
      ...body(),
      ...(shouldPublish ? { publish: true } : {}),
    });
    let updated = response.prompt;
    if (!shouldPublish && props.prompt.isPublic) {
      updated = (await adminApi.unpublishPrompt(props.prompt.id)).prompt;
    }
    message.value = shouldPublish ? '已保存并公开' : '已保存';
    hydrate(updated);
    await loadRevisions();
    emit('updated', updated);
  } catch {
    message.value = '保存失败';
  } finally {
    saving.value = false;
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
        remoteState: uploaded.remoteState ?? 'none',
        remoteError: uploaded.remoteError ?? null,
      });
    }
  } finally {
    uploading.value = false;
  }
}

function cloudLabel(state: MediaRemoteState): string {
  switch (state) {
    case 'ready':
      return '已上云';
    case 'pending':
    case 'uploading':
      return '同步中';
    case 'failed':
      return '同步失败';
    default:
      return '未上云';
  }
}

function canSync(item: EditorMedia): boolean {
  return (
    cloudEnabled.value &&
    (item.remoteState === 'none' || item.remoteState === 'failed') &&
    syncingId.value === null &&
    syncTarget.value === null
  );
}

async function refreshMediaStates(): Promise<void> {
  try {
    const response = await adminApi.prompt(props.prompt.id);
    const states = new Map(response.prompt.media.map((item) => [item.id, item]));
    media.value = media.value.map((item) => {
      const next = states.get(item.id);
      return next
        ? {
            ...item,
            remoteState: next.remoteState ?? item.remoteState,
            remoteError: next.remoteError ?? null,
          }
        : item;
    });
    if (media.value.some((item) => item.remoteState === 'pending' || item.remoteState === 'uploading')) {
      refreshTimer = window.setTimeout(() => void refreshMediaStates(), 2000);
    }
  } catch {
    // Status polling is best-effort; the dialog remains usable.
  }
}

function scheduleMediaRefresh(): void {
  if (refreshTimer) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void refreshMediaStates(), 1200);
}

function openSyncConfirm(item: EditorMedia): void {
  if (!canSync(item)) return;
  syncTarget.value = item;
}

function closeSyncConfirm(): void {
  if (syncingId.value) return;
  syncTarget.value = null;
}

async function confirmSync(): Promise<void> {
  const item = syncTarget.value;
  if (!item || !cloudEnabled.value) return;

  syncingId.value = item.id;
  message.value = '';
  try {
    await adminApi.retryMedia(item.id);
    item.remoteState = 'pending';
    item.remoteError = null;
    message.value = '已加入云端同步队列';
    syncTarget.value = null;
    scheduleMediaRefresh();
  } catch {
    message.value = '加入云端同步失败';
  } finally {
    syncingId.value = null;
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
  void loadCloudSettings();
  void loadTranslationSettings();
  void loadTags();
  void loadRevisions();
});

onBeforeUnmount(() => {
  if (refreshTimer) window.clearTimeout(refreshTimer);
});
</script>

<template>
  <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex h-9 items-center rounded-full border border-white/10 bg-neutral-900/80 p-0.5" aria-label="公开状态">
          <button
            type="button"
            class="h-8 rounded-full px-3 text-[11px] transition"
            :class="form.publicVisible ? 'bg-emerald-500/15 text-emerald-200' : 'text-neutral-500 hover:text-neutral-300'"
            @click="form.publicVisible = true"
          >
            公开
          </button>
          <button
            type="button"
            class="h-8 rounded-full px-3 text-[11px] transition"
            :class="!form.publicVisible ? 'bg-white/10 text-neutral-200' : 'text-neutral-500 hover:text-neutral-300'"
            @click="form.publicVisible = false"
          >
            非公开
          </button>
        </div>

        <div class="flex items-center gap-2" aria-label="NSFW">
          <div class="flex h-9 items-center rounded-full border border-white/10 bg-neutral-900/80 p-0.5">
            <button
              v-for="level in ([0, 1, 2] as const)"
              :key="level"
              type="button"
              class="h-8 rounded-full px-2.5 text-[11px] transition"
              :class="
                Number(form.nsfwLevel) === level
                  ? level === 2
                    ? 'bg-rose-500/15 text-rose-200'
                    : level === 1
                      ? 'bg-amber-500/15 text-amber-200'
                      : 'bg-emerald-500/15 text-emerald-200'
                  : 'text-neutral-500 hover:text-neutral-300'
              "
              @click="form.nsfwLevel = level"
            >
              {{ level === 0 ? 'SFW' : level === 1 ? 'Suggestive' : 'NSFW' }}
            </button>
          </div>
        </div>

        <label class="flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 text-xs text-neutral-400 transition hover:border-white/20">
          <input v-model="form.featured" type="checkbox" class="peer sr-only" />
          <span
            class="flex h-4 w-4 items-center justify-center rounded border transition"
            :class="
              form.featured
                ? 'border-sky-400 bg-sky-500 text-neutral-950'
                : 'border-white/20 bg-transparent text-transparent'
            "
          >
            <svg
              viewBox="0 0 24 24"
              class="h-3 w-3"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m5 12 4 4L19 6" />
            </svg>
          </span>
          推荐
        </label>
      </div>

      <div class="flex flex-wrap gap-2 text-xs">
        <button
          v-if="!prompt.deletedAt"
          type="button"
          class="min-w-24 rounded-full bg-sky-500 px-6 py-2 font-medium text-neutral-950 disabled:opacity-50"
          :disabled="saving"
          @click="save"
        >
          保存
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
          class="rounded-full border border-rose-900/60 bg-rose-950/60 px-3 py-1.5 text-rose-200 transition hover:bg-rose-900/60"
          @click="remove"
        >
          删除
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
          <div class="flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">标题（中文）</label>
            <TranslateAction
              :label="'从英文标题翻译'"
              :disabled="Boolean(translatingField) || !form.titleEn.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('titleEn', 'title', 200)"
            />
          </div>
          <input
            v-model="form.title"
            class="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('title', form.title || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
          <div class="mt-2 flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">Title (English)</label>
            <TranslateAction
              :label="'Translate from Chinese title'"
              :disabled="Boolean(translatingField) || !form.title.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('title', 'titleEn', 200)"
            />
          </div>
          <input
            v-model="form.titleEn"
            class="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('titleEn', form.titleEn || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div>
          <div class="flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">中文提示词</label>
            <TranslateAction
              :label="'从英文提示词翻译'"
              :disabled="Boolean(translatingField) || !form.promptEn.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('promptEn', 'promptZh')"
            />
          </div>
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
          <div class="flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">English prompt</label>
            <TranslateAction
              :label="'Translate from Chinese prompt'"
              :disabled="Boolean(translatingField) || !form.promptZh.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('promptZh', 'promptEn')"
            />
          </div>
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

        <div v-if="NEGATIVE_PROMPT_ENABLED">
          <div class="flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">反向提示词（中文）</label>
            <TranslateAction
              :label="'从英文反向提示词翻译'"
              :disabled="Boolean(translatingField) || !form.negativePromptEn.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('negativePromptEn', 'negativePrompt')"
            />
          </div>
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
          <div class="mt-2 flex items-center justify-between gap-3">
            <label class="text-xs text-neutral-500">Negative prompt (English)</label>
            <TranslateAction
              :label="'Translate from Chinese negative prompt'"
              :disabled="Boolean(translatingField) || !form.negativePrompt.trim()"
              :loading="Boolean(translatingField)"
              @click="translateField('negativePrompt', 'negativePromptEn')"
            />
          </div>
          <textarea
            v-model="form.negativePromptEn"
            rows="2"
            class="mt-1 w-full resize-y rounded-xl border px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            :class="
              changed('negativePromptEn', form.negativePromptEn || null)
                ? 'border-amber-400/50 bg-amber-500/5'
                : 'border-white/10 bg-white/[0.03]'
            "
          />
        </div>

        <div>
          <label class="text-xs text-neutral-500">标签</label>
          <div class="mt-1 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <div class="flex flex-wrap items-center gap-1.5 border-b border-white/5 p-2">
              <span
                v-for="name in selectedTags"
                :key="name"
                class="inline-flex items-center gap-1 rounded-full border border-sky-400/20 bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-100"
              >
                #{{ displayTagName(name) }}
                <button type="button" class="text-sky-300/70 hover:text-white" @click="toggleTag(name)">
                  ×
                </button>
              </span>
              <input
                v-model="tagDraft"
                class="min-w-[9rem] flex-1 bg-transparent px-1 py-1 text-sm text-neutral-200 outline-none placeholder:text-neutral-600"
                placeholder="输入新标签，回车加入"
                @keydown.enter.prevent="addTag"
              />
            </div>

            <div class="flex flex-wrap items-center gap-2 border-b border-white/5 px-2 py-1.5">
              <input
                v-model="tagFilter"
                class="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-xs text-neutral-300 outline-none placeholder:text-neutral-600"
                placeholder="筛选标签…"
              />
              <button type="button" class="text-[11px] text-neutral-400 hover:text-white" @click="selectAllTags">全选</button>
              <button type="button" class="text-[11px] text-neutral-400 hover:text-white" @click="invertTags">反选</button>
              <button type="button" class="text-[11px] text-neutral-500 hover:text-rose-300" @click="clearTags">清空</button>
            </div>

            <div class="max-h-36 overflow-y-auto p-2">
              <div v-if="filteredTags.length === 0" class="px-1 py-2 text-xs text-neutral-600">
                没有匹配标签
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="tag in filteredTags"
                  :key="tag.id"
                  type="button"
                  class="rounded-full border px-2.5 py-1 text-[11px] transition"
                  :class="
                    selectedTags.includes(tag.nameZh)
                      ? 'border-sky-400/30 bg-sky-400/10 text-sky-100'
                      : 'border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-200'
                  "
                  @click="toggleTag(tag.nameZh)"
                >
                  #{{ localizedTagName(tag, locale) }}
                </button>
              </div>
            </div>
          </div>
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
                changed('titleEn', form.titleEn || null) ? '英文标题' : '',
                changed('promptZh', form.promptZh || null) ? '中文' : '',
                changed('promptEn', form.promptEn || null) ? '英文' : '',
                changed('negativePrompt', form.negativePrompt || null) ? '反向' : '',
                changed('negativePromptEn', form.negativePromptEn || null) ? '英文反向' : '',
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
            class="relative overflow-hidden rounded-xl border border-white/10"
          >
            <img :src="item.url" alt="" class="aspect-square w-full object-cover" />
            <button
              v-if="cloudEnabled"
              type="button"
              class="absolute right-1 top-1 z-10 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] backdrop-blur-md transition"
              :class="[
                item.remoteState === 'ready'
                  ? 'border-emerald-400/30 bg-emerald-950/70 text-emerald-200'
                  : item.remoteState === 'pending' || item.remoteState === 'uploading'
                    ? 'border-amber-400/30 bg-amber-950/70 text-amber-200'
                    : item.remoteState === 'failed'
                      ? 'border-rose-400/40 bg-rose-950/70 text-rose-200'
                      : 'border-white/20 bg-neutral-950/70 text-neutral-300',
                canSync(item) ? 'cursor-pointer hover:border-sky-400/50' : 'cursor-default',
              ]"
              :disabled="!canSync(item)"
              :title="
                item.remoteError ??
                (canSync(item) ? '点击同步到云端' : cloudLabel(item.remoteState))
              "
              @click.stop="openSyncConfirm(item)"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-3 w-3"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18Z" />
              </svg>
              {{ cloudLabel(item.remoteState) }}
            </button>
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

  <Teleport to="body">
    <div
      v-if="syncTarget"
      v-backdrop-close="closeSyncConfirm"
      class="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        class="w-full max-w-sm rounded-2xl border border-white/10 bg-neutral-950 p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-media-title"
      >
        <div class="flex items-center gap-2">
          <svg
            viewBox="0 0 24 24"
            class="h-4 w-4 text-sky-300"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18Z" />
          </svg>
          <h3 id="sync-media-title" class="text-sm font-medium text-neutral-100">同步到云端</h3>
        </div>
        <p class="mt-3 text-xs leading-5 text-neutral-300">
          {{
            syncTarget.remoteState === 'failed'
              ? '上次同步失败，确认重试这张图片？'
              : '确认将这张图片同步到云端？'
          }}
        </p>
        <p class="mt-2 text-[11px] leading-5 text-neutral-500">
          原图及所有尺寸将上传到 R2；同步失败时本地文件仍会保留。
        </p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/20 disabled:opacity-50"
            :disabled="syncingId !== null"
            @click="closeSyncConfirm"
          >
            取消
          </button>
          <button
            type="button"
            class="rounded-full bg-sky-500 px-4 py-1.5 text-xs font-medium text-neutral-950 transition hover:bg-sky-400 disabled:opacity-50"
            :disabled="syncingId !== null"
            @click="confirmSync"
          >
            {{ syncingId ? '同步中…' : '确认同步' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="pendingTranslation"
      v-backdrop-close="cancelPreviewTranslation"
      class="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        class="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="translation-preview-title"
      >
        <div class="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <h3 id="translation-preview-title" class="text-sm font-medium text-neutral-100">
              翻译参数预览（LLM）
            </h3>
            <p class="mt-1 text-[11px] text-neutral-500">
              尚未调用任何翻译接口；确认后按翻译配置选择 API 或 LLM。
            </p>
          </div>
          <button
            type="button"
            class="rounded-full border border-white/10 px-2.5 py-1 text-xs text-neutral-400 hover:text-white"
            @click="cancelPreviewTranslation"
          >
            关闭
          </button>
        </div>

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div
            v-if="pendingTranslation.preview.mode === 'api'"
            class="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-[11px] leading-5 text-amber-100"
          >
            当前翻译模式仅使用 API，不会调用 LLM；以下为切换到 LLM 模式后的请求参数。
          </div>

          <div class="grid gap-2 text-[11px] text-neutral-400 sm:grid-cols-4">
            <div class="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
              <div class="text-neutral-600">用途</div>
              <div class="mt-1 text-neutral-200">
                {{ pendingTranslation.kind === 'title' ? '标题翻译' : '提示词翻译' }}
              </div>
            </div>
            <div class="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
              <div class="text-neutral-600">目标语言</div>
              <div class="mt-1 text-neutral-200">{{ pendingTranslation.preview.targetLanguage }}</div>
            </div>
            <div class="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
              <div class="text-neutral-600">模型</div>
              <div class="mt-1 break-all text-neutral-200">{{ pendingTranslation.preview.model }}</div>
            </div>
            <div class="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
              <div class="text-neutral-600">Base URL</div>
              <div class="mt-1 break-all text-neutral-200">{{ pendingTranslation.preview.baseUrl }}</div>
            </div>
          </div>

          <div>
            <div class="mb-1.5 text-[11px] text-neutral-500">System message（含目标语言）</div>
            <pre class="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-5 text-neutral-200">{{ pendingTranslation.preview.messages[0]?.content }}</pre>
          </div>

          <div>
            <div class="mb-1.5 text-[11px] text-neutral-500">待翻译内容</div>
            <pre class="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-5 text-neutral-200">{{ pendingTranslation.preview.messages[1]?.content }}</pre>
          </div>

          <div>
            <div class="mb-1.5 text-[11px] text-neutral-500">实际请求参数</div>
            <pre class="max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] leading-5 text-sky-100/90">{{ previewPayload }}</pre>
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
          <button
            type="button"
            class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:border-white/20 disabled:opacity-50"
            :disabled="Boolean(translatingField)"
            @click="cancelPreviewTranslation"
          >
            取消
          </button>
          <button
            type="button"
            class="rounded-full bg-sky-500 px-4 py-1.5 text-xs font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
            :disabled="Boolean(translatingField)"
            @click="confirmPreviewTranslation"
          >
            {{ translatingField ? '翻译中…' : '确认并翻译' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="translationProcess"
      v-backdrop-close="closeTranslationProcess"
      class="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        class="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="translation-process-title"
      >
        <div class="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <h3 id="translation-process-title" class="text-sm font-medium text-neutral-100">
              翻译过程
            </h3>
            <p class="mt-1 text-[11px] text-neutral-500">
              {{ translationProcessTitle }} · 流式输出
            </p>
          </div>
          <button
            type="button"
            class="rounded-full border border-white/10 px-2.5 py-1 text-xs text-neutral-400 hover:text-white"
            @click="closeTranslationProcess"
          >
            {{ translationProcess.running ? '取消并关闭' : '关闭' }}
          </button>
        </div>

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div class="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <div class="flex items-center gap-2 text-[11px] text-neutral-500">
              <span
                v-if="translationProcess.running"
                class="h-3 w-3 animate-spin rounded-full border border-sky-400/40 border-t-sky-300"
              />
              <span
                v-else
                class="h-2 w-2 rounded-full"
                :class="translationProcess.error ? 'bg-rose-400' : 'bg-emerald-400'"
              />
              当前翻译过程
            </div>
            <p class="mt-2 text-sm text-neutral-200">{{ translationProcess.status }}</p>
          </div>

          <div class="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <div>
              <div class="text-xs text-neutral-300">自动填入</div>
              <p class="mt-1 text-[11px] leading-5 text-neutral-500">
                开启后，翻译完成会自动写入对应输入框。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="translationAutoFill"
              class="relative h-6 w-11 shrink-0 rounded-full border transition"
              :class="translationAutoFill ? 'border-sky-400/40 bg-sky-500/30' : 'border-white/10 bg-white/10'"
              @click="toggleTranslationAutoFill"
            >
              <span
                class="absolute top-1 left-1 h-4 w-4 rounded-full bg-white transition"
                :class="translationAutoFill ? 'translate-x-5' : 'translate-x-0'"
              />
            </button>
          </div>

          <div v-if="translationProcess.thinking" class="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <button
              type="button"
              class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs text-neutral-300 hover:bg-white/[0.03]"
              @click="toggleTranslationThinking"
            >
              <span class="flex items-center gap-2">
                <span class="text-[10px] text-neutral-500">{{ translationProcess.thinkingOpen ? '▾' : '▸' }}</span>
                思考过程
                <span class="text-[11px] text-neutral-500">{{ translationProcess.thinking.length }} 字</span>
              </span>
              <span class="text-[11px] text-neutral-500">
                {{ translationProcess.running ? '实时输出' : '已完成' }}
              </span>
            </button>
            <pre
              v-if="translationProcess.thinkingOpen"
              ref="thinkingScroll"
              class="max-h-56 overflow-auto whitespace-pre-wrap break-words border-t border-white/10 bg-black/30 px-4 py-3 text-[11px] leading-5 text-neutral-400"
            >{{ translationProcess.thinking }}<span v-if="translationProcess.running" class="animate-pulse text-sky-300">▍</span></pre>
          </div>

          <div class="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <button
              type="button"
              class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs text-neutral-300 hover:bg-white/[0.03]"
              @click="toggleTranslationOutput"
            >
              <span class="flex items-center gap-2">
                <span class="text-[10px] text-neutral-500">{{ translationProcess.outputOpen ? '▾' : '▸' }}</span>
                翻译输出
                <span class="text-[11px] text-neutral-500">{{ translationProcess.output.length }} 字</span>
              </span>
              <span v-if="translationProcess.running" class="text-[11px] text-sky-300">流式输出中…</span>
              <span v-else-if="translationProcess.done" class="text-[11px] text-emerald-400">已完成</span>
              <span v-else-if="translationProcess.error" class="text-[11px] text-rose-300">失败</span>
              <span v-else class="text-[11px] text-neutral-500">等待输出</span>
            </button>
            <template v-if="translationProcess.outputOpen">
              <pre
                v-if="translationProcess.output"
                ref="outputScroll"
                class="max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-white/10 bg-black/30 px-4 py-3 text-xs leading-5 text-neutral-100"
              >{{ translationProcess.output }}<span v-if="translationProcess.running" class="animate-pulse text-sky-300">▍</span></pre>
              <div
                v-else
                class="border-t border-white/10 bg-black/20 px-3 py-6 text-center text-xs text-neutral-600"
              >
                等待翻译输出…
              </div>
            </template>
          </div>
          <p
            v-if="translationProcess.error"
            class="rounded-xl border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-[11px] leading-5 text-rose-200"
          >
            {{ translationProcess.error }}
          </p>
        </div>

        <div class="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
          <button
            type="button"
            class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:border-white/20"
            @click="closeTranslationProcess"
          >
            {{ translationProcess.running ? '取消' : '关闭' }}
          </button>
          <button
            v-if="translationProcess.done && !translationProcess.applied"
            type="button"
            class="rounded-full bg-sky-500 px-4 py-1.5 text-xs font-medium text-neutral-950 hover:bg-sky-400"
            @click="applyProcessTranslation"
          >
            填入结果
          </button>
        </div>
      </div>
    </div>
  </Teleport>
  </div>
</template>
