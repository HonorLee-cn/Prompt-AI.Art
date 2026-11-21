<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import MeLayout from '../components/MeLayout.vue';
import TagPicker from '../components/TagPicker.vue';
import { ApiError, api } from '../lib/api';
import { NEGATIVE_PROMPT_ENABLED } from '../lib/features';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import TranslateAction from '../components/TranslateAction.vue';
import type { Prompt, Tag, TranslationScope, TranslationStreamEvent } from '../types';

interface EditorMedia {
  id: string;
  url: string;
  variants: Record<string, string>;
  blurhash: string | null;
}

const props = defineProps<{ promptId?: string }>();
const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const isNew = computed(() => !props.promptId);
const draftKey = computed(() => `promptai.draft.${props.promptId ?? 'new'}`);
const prompt = ref<Prompt | null>(null);
const availableTags = ref<Tag[]>([]);
const media = ref<EditorMedia[]>([]);
const loading = ref(true);
const saving = ref(false);
const translating = ref(false);
const error = ref('');
const draftRestored = ref(false);
const reverseApplied = ref(false);
const draftSaved = ref(false);
const ready = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
let draftTimer: number | undefined;
let skipDraft = true;

const form = reactive({
  title: '',
  titleEn: '',
  promptZh: '',
  promptEn: '',
  negativePrompt: '',
  negativePromptEn: '',
  nsfwLevel: 0,
  tags: [] as string[],
});

const statusLabel = computed(() => {
  if (!prompt.value) return t('me.statusPrivate');
  if (prompt.value.review?.blockedAt) return t('me.statusBlocked');
  if (prompt.value.review?.status === 'pending') return t('me.statusPending');
  if (prompt.value.isPublic) return t('me.statusPublic');
  if (prompt.value.review?.status === 'approved') return t('me.statusHidden');
  return t('me.statusPrivate');
});

function hydrate(value: Prompt): void {
  prompt.value = value;
  form.title = value.title ?? '';
  form.titleEn = value.titleEn ?? '';
  form.promptZh = value.promptZh ?? '';
  form.promptEn = value.promptEn ?? '';
  form.negativePrompt = value.negativePrompt ?? '';
  form.negativePromptEn = value.negativePromptEn ?? '';
  form.nsfwLevel = value.nsfwLevel;
  form.tags = value.tags.map((tag) => tag.nameZh);
  media.value = value.media.map((item) => ({
    id: item.id,
    url: item.variants['m'] ?? item.variants['s'] ?? item.url,
    variants: item.variants,
    blurhash: item.blurhash,
  }));
}

function saveDraft(): void {
  if (!ready.value) return;
  if (skipDraft) {
    skipDraft = false;
    return;
  }
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => {
    localStorage.setItem(
      draftKey.value,
      JSON.stringify({
        form: { ...form },
        media: media.value,
        savedAt: new Date().toISOString(),
      }),
    );
    draftSaved.value = true;
  }, 600);
}

function restoreDraft(): boolean {
  const raw = localStorage.getItem(draftKey.value);
  if (!raw) return false;

  try {
    const draft = JSON.parse(raw) as {
      form?: typeof form;
      media?: EditorMedia[];
    };
    if (!draft.form) return false;

    const draftForm = draft.form as typeof form & { tagsText?: string };
    Object.assign(form, draftForm);
    form.tags = Array.isArray(draftForm.tags)
      ? draftForm.tags
      : (draftForm.tagsText ?? '')
          .split(/[,，]/)
          .map((value) => value.trim())
          .filter(Boolean);
    media.value = Array.isArray(draft.media) ? draft.media : [];
    draftRestored.value = true;
    return true;
  } catch {
    return false;
  }
}

function applyReverseDraft(): boolean {
  const raw = sessionStorage.getItem('promptai.reverseDraft');
  if (!raw) return false;

  try {
    const draft = JSON.parse(raw) as {
      form?: Partial<typeof form>;
      media?: EditorMedia;
    };
    if (draft.form) {
      const reverseForm = draft.form as typeof form & { tagsText?: string };
      Object.assign(form, reverseForm);
      form.tags = Array.isArray(reverseForm.tags)
        ? reverseForm.tags
        : (reverseForm.tagsText ?? '')
            .split(/[,，]/)
            .map((value) => value.trim())
            .filter(Boolean);
    }
    if (draft.media) media.value = [draft.media];
    sessionStorage.removeItem('promptai.reverseDraft');
    reverseApplied.value = true;
    skipDraft = true;
    return true;
  } catch {
    sessionStorage.removeItem('promptai.reverseDraft');
    return false;
  }
}

function discardDraft(): void {
  localStorage.removeItem(draftKey.value);
  draftRestored.value = false;
  draftSaved.value = false;
  skipDraft = true;
  if (prompt.value) hydrate(prompt.value);
}

async function loadTags(): Promise<void> {
  try {
    availableTags.value = (await api.getAllTags({ limit: 500 })).data;
  } catch {
    availableTags.value = [];
  }
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    if (props.promptId) {
      const response = await api.getPrompt(props.promptId);
      if (!response.prompt.canEdit) throw new Error('forbidden');
      hydrate(response.prompt);
    }
    if (!props.promptId) applyReverseDraft();
    if (!reverseApplied.value) restoreDraft();
    skipDraft = true;
  } catch {
    error.value = t('auth.genericError');
  } finally {
    loading.value = false;
    ready.value = true;
  }
}

async function save(publishAfter = false): Promise<void> {
  if (!form.promptZh.trim() && !form.promptEn.trim()) {
    toast.push(t('me.promptZh'), 'error');
    return;
  }

  saving.value = true;
  try {
    const body = {
      title: form.title.trim() || null,
      titleEn: form.titleEn.trim() || null,
      promptZh: form.promptZh.trim() || null,
      promptEn: form.promptEn.trim() || null,
      negativePrompt: form.negativePrompt.trim() || null,
      negativePromptEn: form.negativePromptEn.trim() || null,
      nsfwLevel: Number(form.nsfwLevel),
      tags: form.tags,
      mediaIds: media.value.map((item) => item.id),
    };

    let saved: Prompt;
    if (props.promptId) {
      saved = (await api.updatePrompt(props.promptId, body)).prompt;
      skipDraft = true;
      hydrate(saved);
    } else {
      saved = (await api.createPrompt(body)).prompt;
    }

    if (publishAfter) {
      saved = (await api.publishPrompt(saved.id)).prompt;
    }

    localStorage.removeItem(draftKey.value);
    draftRestored.value = false;
    draftSaved.value = false;
    toast.push(t('me.saved'));

    window.clearTimeout(draftTimer);
    skipDraft = true;
    await router.replace(localePath('/me/prompts'));
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'DUPLICATE_CONTENT') {
      toast.push(t('auth.genericError'), 'error');
    } else {
      toast.push(t('auth.genericError'), 'error');
    }
  } finally {
    saving.value = false;
  }
}

async function withdraw(): Promise<void> {
  if (!prompt.value) return;
  try {
    hydrate((await api.unpublishPrompt(prompt.value.id)).prompt);
    toast.push(t('me.unpublish'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

type BilingualField =
  | 'title'
  | 'titleEn'
  | 'promptZh'
  | 'promptEn'
  | 'negativePrompt'
  | 'negativePromptEn';

interface TranslationProcessState {
  token: number;
  target: BilingualField;
  maxLength?: number;
  kind: TranslationScope;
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
const translationAbort = ref<AbortController | null>(null);
let translationToken = 0;
const translationAutoFill = ref(
  typeof localStorage === 'undefined' || localStorage.getItem('promptai.translation.autoFill') !== '0',
);
const translationProcessTitle = computed(() =>
  translationProcess.value?.kind === 'title' ? '标题翻译' : '提示词翻译',
);

function applyTranslationResult(state: TranslationProcessState): void {
  if (state.applied || !state.output.trim()) return;
  form[state.target] = state.maxLength
    ? state.output.slice(0, state.maxLength)
    : state.output;
  state.applied = true;
}

function closeTranslationProcess(): void {
  translationAbort.value?.abort();
  translationAbort.value = null;
  translationProcess.value = null;
  translating.value = false;
}

function finishAutoFill(state: TranslationProcessState): void {
  applyTranslationResult(state);
  if (translationProcess.value?.token === state.token) {
    closeTranslationProcess();
    toast.push('翻译完成，已自动填入。', 'info');
  }
}

async function translateField(
  source: BilingualField,
  target: BilingualField,
  maxLength?: number,
): Promise<void> {
  const text = form[source];
  if (!text.trim() || translating.value) return;

  const sourceLang = source.endsWith('En') ? 'en' : 'zh';
  const targetLang = target.endsWith('En') ? 'en' : 'zh';
  const kind: TranslationScope = target.startsWith('title') ? 'title' : 'prompt';
  const state = reactive<TranslationProcessState>({
    token: ++translationToken,
    target,
    maxLength,
    kind,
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
  translating.value = true;

  const controller = new AbortController();
  translationAbort.value = controller;
  try {
    await api.streamTranslation(
      { text, from: sourceLang, to: targetLang, kind },
      (event: TranslationStreamEvent) => {
        if (translationProcess.value?.token !== state.token) return;
        if (event.type === 'status') {
          state.status = event.message;
        } else if (event.type === 'thinking') {
          if (!state.thinking) state.status = '模型正在思考…';
          state.thinking += event.text;
        } else if (event.type === 'delta') {
          if (state.status === '模型正在思考…') state.status = '正在生成翻译…';
          state.output += event.text;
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

    if (translationProcess.value?.token !== state.token) return;
    if (state.error) return;
    if (!state.output.trim()) {
      state.error = '翻译接口没有返回结果。';
      state.status = '翻译失败';
      return;
    }
    state.done = true;
    state.status = '翻译完成';
    if (translationAutoFill.value) finishAutoFill(state);
  } catch (caught) {
    if (controller.signal.aborted) {
      state.status = '已取消';
      return;
    }
    if (caught instanceof ApiError && caught.code === 'TRANSLATION_UNAVAILABLE') {
      state.error = t('me.translateUnavailable');
    } else {
      state.error = caught instanceof ApiError ? caught.message : '翻译失败，请检查翻译配置。';
    }
    state.status = '翻译失败';
  } finally {
    if (translationProcess.value?.token === state.token) {
      state.running = false;
      translating.value = false;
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
  if (translationAutoFill.value && state?.done && !state.applied) finishAutoFill(state);
}

function applyProcessTranslation(): void {
  const state = translationProcess.value;
  if (!state) return;
  applyTranslationResult(state);
  if (!state.applied) return;
  closeTranslationProcess();
  toast.push('翻译结果已填入。', 'info');
}

function toggleTranslationThinking(): void {
  const state = translationProcess.value;
  if (state) state.thinkingOpen = !state.thinkingOpen;
}

function toggleTranslationOutput(): void {
  const state = translationProcess.value;
  if (state) state.outputOpen = !state.outputOpen;
}

async function onFiles(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';

  for (const file of files) {
    if (media.value.length >= 9) {
      toast.push(t('me.mediaLabel'), 'error');
      break;
    }

    try {
      const uploaded = await api.uploadMedia(file);
      media.value.push({
        id: uploaded.id,
        url: uploaded.variants['m'] ?? uploaded.variants['s'] ?? uploaded.url,
        variants: uploaded.variants,
        blurhash: uploaded.blurhash,
      });
    } catch {
      toast.push(t('auth.genericError'), 'error');
    }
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

function removeMedia(index: number): void {
  media.value = media.value.filter((_, itemIndex) => itemIndex !== index);
}

onMounted(async () => {
  await auth.init();
  await Promise.all([load(), loadTags()]);
});

watch([form, media], saveDraft, { deep: true });

onBeforeUnmount(() => {
  window.clearTimeout(draftTimer);
  translationAbort.value?.abort();
});
</script>

<template>
  <MeLayout>
    <div
      v-if="loading"
      class="h-72 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
    />

    <div
      v-else-if="error"
      class="rounded-2xl border border-rose-400/20 bg-rose-500/5 p-8 text-sm text-rose-200"
    >
      {{ error }}
    </div>

    <template v-else>
      <div class="mx-auto max-w-4xl">
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <RouterLink
              :to="localePath('/me/prompts')"
              class="text-xs text-neutral-500 hover:text-neutral-300"
            >
              ← {{ t('me.prompts') }}
            </RouterLink>
            <h1 class="mt-2 text-2xl font-semibold text-neutral-100">
              {{ isNew ? t('me.editorNewTitle') : t('me.editorEditTitle') }}
            </h1>
            <p class="mt-1 text-sm text-neutral-500">{{ t('me.editorSubtitle') }}</p>
          </div>
          <span class="rounded-full bg-white/5 px-3 py-1 text-xs text-neutral-400">
            {{ t('me.currentStatus') }}: {{ statusLabel }}
          </span>
        </header>

        <div class="mt-5 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
          <span v-if="draftRestored" class="rounded-full bg-amber-500/10 px-3 py-1 text-amber-200">
            {{ t('me.draftRestored') }}
          </span>
          <button
            v-if="draftRestored"
            type="button"
            class="text-neutral-400 underline-offset-4 hover:underline"
            @click="discardDraft"
          >
            {{ t('me.discardDraft') }}
          </button>
          <span v-else-if="reverseApplied" class="rounded-full bg-sky-500/10 px-3 py-1 text-sky-200">
            {{ t('reverse.reverseApplied') }}
          </span>
          <span v-else-if="draftSaved">{{ t('me.saved') }}</span>
        </div>

        <div class="mt-6 space-y-6">
          <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div class="flex items-center justify-between gap-3">
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.mediaLabel')
              }}</label>
              <button
                type="button"
                class="rounded-full border border-white/10 px-3 py-1 text-xs text-neutral-300 transition hover:border-white/20 hover:text-white"
                @click="fileInput?.click()"
              >
                + {{ t('me.addImage') }}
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

            <button
              v-if="media.length === 0"
              type="button"
              class="mt-4 flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-6 py-10 text-center text-xs text-neutral-600 transition hover:border-white/20 hover:text-neutral-400"
              @click="fileInput?.click()"
            >
              <span class="text-2xl leading-none">+</span>
              <span class="mt-2">{{ t('me.addImage') }}</span>
              <span class="mt-1">PNG / JPG / WebP · max 9</span>
            </button>

            <div v-else class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div
                v-for="(item, index) in media"
                :key="item.id"
                class="overflow-hidden rounded-xl border border-white/10 bg-black/30"
              >
                <img :src="item.url" alt="" class="aspect-square w-full object-cover" />
                <div class="flex items-center justify-between gap-1 p-1.5 text-[10px] text-neutral-500">
                  <button type="button" :disabled="index === 0" class="disabled:opacity-30" @click="moveMedia(index, -1)">
                    ←
                  </button>
                  <span v-if="index === 0" class="text-sky-300">main</span>
                  <button type="button" class="text-rose-300" @click="removeMedia(index)">
                    {{ t('me.removeImage') }}
                  </button>
                  <button type="button" :disabled="index === media.length - 1" class="disabled:opacity-30" @click="moveMedia(index, 1)">
                    →
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section class="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div>
              <div class="flex items-center justify-between gap-3">
                <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                  t('me.titleZhLabel')
                }}</label>
                <TranslateAction
                  v-if="auth.features.translate"
                  :label="t('me.translateFromEnTitle')"
                  :disabled="translating || !form.titleEn.trim()"
                  :loading="translating"
                  @click="translateField('titleEn', 'title', 200)"
                />
              </div>
              <input
                v-model="form.title"
                class="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </div>
            <div>
              <div class="flex items-center justify-between gap-3">
                <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                  t('me.titleEnLabel')
                }}</label>
                <TranslateAction
                  v-if="auth.features.translate"
                  :label="t('me.translateFromZhTitle')"
                  :disabled="translating || !form.title.trim()"
                  :loading="translating"
                  @click="translateField('title', 'titleEn', 200)"
                />
              </div>
              <input
                v-model="form.titleEn"
                class="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </div>
          </section>

          <section class="space-y-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div>
              <div class="flex items-center justify-between gap-3">
                <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                  t('me.promptZh')
                }}</label>
                <TranslateAction
                  v-if="auth.features.translate"
                  :label="t('me.translateFromEnPrompt')"
                  :disabled="translating || !form.promptEn.trim()"
                  :loading="translating"
                  @click="translateField('promptEn', 'promptZh')"
                />
              </div>
              <textarea
                v-model="form.promptZh"
                rows="7"
                class="mt-2 min-h-[11rem] w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </div>
            <div>
              <div class="flex items-center justify-between gap-3">
                <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                  t('me.promptEn')
                }}</label>
                <TranslateAction
                  v-if="auth.features.translate"
                  :label="t('me.translateFromZhPrompt')"
                  :disabled="translating || !form.promptZh.trim()"
                  :loading="translating"
                  @click="translateField('promptZh', 'promptEn')"
                />
              </div>
              <textarea
                v-model="form.promptEn"
                rows="7"
                class="mt-2 min-h-[11rem] w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
              />
            </div>
          </section>

          <section class="space-y-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div>
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.tags')
              }}</label>
              <TagPicker v-model="form.tags" :available="availableTags" class="mt-2" />
            </div>

            <div>
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.nsfwLabel')
              }}</label>
              <div class="mt-2 grid h-10 grid-cols-3 gap-1 rounded-xl border border-white/10 bg-neutral-900/80 p-1">
                <button
                  v-for="level in ([0, 1, 2] as const)"
                  :key="level"
                  type="button"
                  class="h-8 rounded-lg px-3 text-xs transition"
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
          </section>
        </div>

        <div class="mt-6 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
          <button
            v-if="prompt && (prompt.isPublic || prompt.review?.status === 'pending')"
            type="button"
            class="rounded-xl border border-amber-400/20 px-5 py-2.5 text-sm text-amber-200 transition hover:bg-amber-500/10 disabled:opacity-50 sm:mr-auto"
            :disabled="saving"
            @click="withdraw"
          >
            {{ t('me.unpublish') }}
          </button>
          <div class="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              class="w-full rounded-xl bg-sky-500 px-6 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:opacity-50 sm:w-auto"
              :disabled="saving"
              @click="save(false)"
            >
              {{ saving ? t('me.saving') : t('me.save') }}
            </button>
            <button
              type="button"
              class="w-full rounded-xl border border-emerald-400/30 px-6 py-2.5 text-sm text-emerald-200 transition hover:bg-emerald-500/10 disabled:opacity-50 sm:w-auto"
              :disabled="saving"
              @click="save(true)"
            >
              {{ t('me.saveAndPublish') }}
            </button>
          </div>
        </div>
        <p class="mt-3 text-xs leading-5 text-neutral-600">{{ t('me.publicHint') }}</p>
      </div>
    </template>

    <Teleport to="body">
      <div
        v-if="translationProcess"
        class="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      >
        <div
          class="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-translation-process-title"
        >
          <div class="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <h3 id="user-translation-process-title" class="text-sm font-medium text-neutral-100">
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

            <div
              v-if="translationProcess.thinking || translationProcess.status === '模型正在思考…'"
              class="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]"
            >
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
                class="max-h-56 overflow-auto whitespace-pre-wrap break-words border-t border-white/10 bg-black/30 px-4 py-3 text-[11px] leading-5 text-neutral-400"
              >{{ translationProcess.thinking || '等待模型思考输出…' }}<span v-if="translationProcess.running" class="animate-pulse text-sky-300">▍</span></pre>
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
  </MeLayout>
</template>
