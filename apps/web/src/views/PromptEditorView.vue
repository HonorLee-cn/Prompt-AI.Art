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
import type { Prompt, Tag, TranslationScope } from '../types';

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

    if (!props.promptId) {
      await router.replace(localePath(`/me/prompts/${saved.id}/edit`));
    } else {
      skipDraft = true;
      hydrate(saved);
    }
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

async function translateField(
  source: BilingualField,
  target: BilingualField,
  maxLength?: number,
): Promise<void> {
  const text = form[source];
  if (!text.trim()) return;

  translating.value = true;
  try {
    const sourceLang = source.endsWith('En') ? 'en' : 'zh';
    const targetLang = target.endsWith('En') ? 'en' : 'zh';
    const kind: TranslationScope = target.startsWith('title') ? 'title' : 'prompt';
    const response = await api.translate(text, sourceLang, targetLang, kind);
    form[target] = maxLength ? response.text.slice(0, maxLength) : response.text;
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'TRANSLATION_UNAVAILABLE') {
      toast.push(t('me.translateUnavailable'), 'error');
    } else {
      toast.push(t('auth.genericError'), 'error');
    }
  } finally {
    translating.value = false;
  }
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

onBeforeUnmount(() => window.clearTimeout(draftTimer));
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

      <div class="mt-6 grid items-stretch gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div class="flex min-h-full flex-col gap-5">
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
            <div class="mt-3 flex items-center justify-between gap-3">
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

          <div class="flex flex-1 flex-col">
            <div class="flex items-center justify-between">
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
              class="mt-2 min-h-[11rem] w-full flex-1 resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>

          <div class="flex flex-1 flex-col">
            <div class="flex items-center justify-between">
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
              class="mt-2 min-h-[11rem] w-full flex-1 resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>

          <div v-if="NEGATIVE_PROMPT_ENABLED">
            <div class="flex items-center justify-between gap-3">
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.negativeZhLabel')
              }}</label>
              <TranslateAction
                v-if="auth.features.translate"
                :label="t('me.translateFromEnNegative')"
                :disabled="translating || !form.negativePromptEn.trim()"
                :loading="translating"
                @click="translateField('negativePromptEn', 'negativePrompt')"
              />
            </div>
            <textarea
              v-model="form.negativePrompt"
              rows="3"
              class="mt-2 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
            <div class="mt-3 flex items-center justify-between gap-3">
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.negativeEnLabel')
              }}</label>
              <TranslateAction
                v-if="auth.features.translate"
                :label="t('me.translateFromZhNegative')"
                :disabled="translating || !form.negativePrompt.trim()"
                :loading="translating"
                @click="translateField('negativePrompt', 'negativePromptEn')"
              />
            </div>
            <textarea
              v-model="form.negativePromptEn"
              rows="3"
              class="mt-2 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
        </div>

        <aside class="flex h-full flex-col gap-5">
          <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div class="flex items-center justify-between">
              <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
                t('me.mediaLabel')
              }}</label>
              <button
                type="button"
                class="rounded-full border border-white/10 px-3 py-1 text-xs text-neutral-300 hover:text-white"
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

            <div
              v-if="media.length === 0"
              class="mt-4 rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-neutral-600"
            >
              {{ t('me.addImage') }}
            </div>

            <div class="mt-4 grid grid-cols-2 gap-3">
              <div
                v-for="(item, index) in media"
                :key="item.id"
                class="overflow-hidden rounded-xl border border-white/10 bg-black/30"
              >
                <img :src="item.url" alt="" class="aspect-square w-full object-cover" />
                <div
                  class="flex items-center justify-between gap-1 p-1.5 text-[10px] text-neutral-500"
                >
                  <button
                    type="button"
                    :disabled="index === 0"
                    class="disabled:opacity-30"
                    @click="moveMedia(index, -1)"
                  >
                    ←
                  </button>
                  <span v-if="index === 0" class="text-sky-300">main</span>
                  <button type="button" class="text-rose-300" @click="removeMedia(index)">
                    {{ t('me.removeImage') }}
                  </button>
                  <button
                    type="button"
                    :disabled="index === media.length - 1"
                    class="disabled:opacity-30"
                    @click="moveMedia(index, 1)"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <label class="text-xs uppercase tracking-[0.2em] text-neutral-500">{{
              t('me.tags')
            }}</label>
            <TagPicker v-model="form.tags" :available="availableTags" class="mt-2" />

            <label class="mt-4 block text-xs uppercase tracking-[0.2em] text-neutral-500">{{
              t('me.nsfwLabel')
            }}</label>
            <div class="mt-2 flex h-10 w-full items-center rounded-xl border border-white/10 bg-neutral-900/80 p-1">
              <button
                v-for="level in ([0, 1, 2] as const)"
                :key="level"
                type="button"
                class="h-8 flex-1 rounded-lg px-3 text-xs transition"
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

          <div class="space-y-2">
            <button
              v-if="prompt && (prompt.isPublic || prompt.review?.status === 'pending')"
              type="button"
              class="w-full rounded-xl border border-amber-400/20 py-2.5 text-sm text-amber-200 hover:bg-amber-500/10"
              @click="withdraw"
            >
              {{ t('me.unpublish') }}
            </button>
            <p class="pt-1 text-xs leading-5 text-neutral-600">{{ t('me.publicHint') }}</p>
          </div>
        </aside>
      </div>

      <div class="mt-6 flex flex-col-reverse gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-end">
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
    </template>
  </MeLayout>
</template>
