<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import MeLayout from '../components/MeLayout.vue';
import TagPicker from '../components/TagPicker.vue';
import { useAuthStore } from '../stores/auth';
import { ApiError, aiApi, api } from '../lib/api';
import { NEGATIVE_PROMPT_ENABLED } from '../lib/features';
import { localePath } from '../router';
import type { AiJob, MediaUpload, ReverseQuota, Tag } from '../types';

const { t, locale } = useI18n();
const router = useRouter();
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.isAdmin);

const fileInput = ref<HTMLInputElement | null>(null);
const file = ref<File | null>(null);
const preview = ref('');
const dragging = ref(false);
const job = ref<AiJob | null>(null);
const media = ref<MediaUpload | null>(null);
const polling = ref(false);
const error = ref('');
const availableTags = ref<Tag[]>([]);
const quota = ref<ReverseQuota | null>(null);
const debugJob = ref<AiJob | null>(null);
const debugOpen = ref(false);

const activeLanguage = computed<'zh' | 'en'>(() =>
  String(locale.value).toLowerCase().startsWith('en') ? 'en' : 'zh',
);

const debugText = computed(() => {
  const value = debugJob.value;
  if (!value) return '{}';
  return JSON.stringify(
    value.debug ?? {
      model: value.model ?? null,
      promptVersion: value.promptVersion ?? null,
      status: value.status,
      errorCode: value.errorCode,
      errorMessage: value.errorMessage,
    },
    null,
    2,
  );
});

const progressText = computed(() => {
  if (!polling.value) return '';
  if (!job.value) return t('reverse.reading');
  if (job.value.status === 'queued') return t('reverse.queued');
  return t('reverse.analyzing');
});

const form = reactive({
  title: '',
  promptZh: '',
  promptEn: '',
  negativePrompt: '',
  nsfwLevel: 0,
  tags: [] as string[],
});

let timer: number | undefined;
let pollAttempts = 0;

function errorText(caught: unknown): string {
  if (caught instanceof ApiError) {
    switch (caught.code) {
      case 'AI_NOT_CONFIGURED':
        return t('reverse.errorUnconfigured');
      case 'AI_QUOTA_EXCEEDED':
        return t('reverse.errorQuota');
      case 'AI_TIMEOUT':
        return t('reverse.errorTimeout');
      case 'AI_INVALID_RESPONSE':
        return t('reverse.errorInvalid');
      case 'AI_PROVIDER_ERROR':
        return t('reverse.errorProvider');
      default:
        return caught.message || t('reverse.errorGeneric');
    }
  }
  return t('reverse.errorGeneric');
}

function clearForm(): void {
  form.title = '';
  form.promptZh = '';
  form.promptEn = '';
  form.negativePrompt = '';
  form.nsfwLevel = 0;
  form.tags = [];
}

function applyResult(value: AiJob): void {
  if (!value.result) return;
  const language = activeLanguage.value;
  form.title = value.result.title;
  form.promptZh = language === 'zh' ? value.result.promptZh : '';
  form.promptEn = language === 'en' ? value.result.promptEn : '';
  form.negativePrompt = value.result.negativePrompt;
  form.nsfwLevel = value.result.nsfwLevel;
  form.tags = [];
  media.value = value.media;
}

function rememberDebug(value: AiJob): void {
  debugJob.value = value;
  if (isAdmin.value) debugOpen.value = true;
}

function stopPolling(): void {
  window.clearInterval(timer);
  timer = undefined;
  polling.value = false;
}

function poll(): void {
  if (!job.value) return;
  pollAttempts = 0;

  timer = window.setInterval(async () => {
    if (!job.value) return;
    pollAttempts += 1;

    if (pollAttempts > 60) {
      error.value = t('reverse.errorTimeout');
      stopPolling();
      return;
    }

    try {
      const response = await aiApi.getJob(job.value.id);
      job.value = response.job;

      if (response.job.status === 'succeeded') {
        applyResult(response.job);
        stopPolling();
      } else if (response.job.status === 'failed') {
        error.value = errorText(
          new ApiError(
            response.job.errorCode ?? 'AI_PROVIDER_ERROR',
            response.job.errorMessage ?? t('reverse.errorGeneric'),
            500,
          ),
        );
        rememberDebug(response.job);
        stopPolling();
      }
    } catch (caught) {
      error.value = errorText(caught);
      stopPolling();
    }
  }, 1500);
}

async function start(request: Promise<{ job: AiJob }>): Promise<void> {
  stopPolling();
  error.value = '';
  job.value = null;
  media.value = null;
  debugJob.value = null;
  debugOpen.value = false;
  clearForm();
  polling.value = true;

  try {
    const response = await request;
    job.value = response.job;
    void loadQuota();

    if (response.job.status === 'succeeded') {
      applyResult(response.job);
      polling.value = false;
    } else if (response.job.status === 'failed') {
      error.value = errorText(
        new ApiError(
          response.job.errorCode ?? 'AI_PROVIDER_ERROR',
          response.job.errorMessage ?? t('reverse.errorGeneric'),
          500,
        ),
      );
      rememberDebug(response.job);
      polling.value = false;
    } else {
      poll();
    }
  } catch (caught) {
    error.value = errorText(caught);
    if (caught instanceof ApiError && caught.code === 'AI_QUOTA_EXCEEDED') {
      void loadQuota();
    }
    polling.value = false;
  }
}

function applyFile(selected: File): void {
  stopPolling();
  file.value = selected;
  job.value = null;
  media.value = null;
  error.value = '';
  debugJob.value = null;
  debugOpen.value = false;
  clearForm();
  if (preview.value.startsWith('blob:')) URL.revokeObjectURL(preview.value);
  preview.value = URL.createObjectURL(selected);
}

function onFile(event: Event): void {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  input.value = '';
  if (selected) applyFile(selected);
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  const selected = event.dataTransfer?.files?.[0];
  if (selected) applyFile(selected);
}

function submitFile(): void {
  if (!file.value || polling.value) return;
  void start(aiApi.reverseUpload(file.value, activeLanguage.value));
}

function collect(): void {
  if (!media.value) return;

  sessionStorage.setItem(
    'promptai.reverseDraft',
    JSON.stringify({
      form: {
        title: activeLanguage.value === 'zh' ? form.title : '',
        titleEn: activeLanguage.value === 'en' ? form.title : '',
        promptZh: form.promptZh,
        promptEn: form.promptEn,
        negativePrompt: activeLanguage.value === 'zh' ? form.negativePrompt : '',
        negativePromptEn: activeLanguage.value === 'en' ? form.negativePrompt : '',
        nsfwLevel: form.nsfwLevel,
        tags: form.tags,
      },
      media: {
        id: media.value.id,
        url: media.value.variants['m'] ?? media.value.variants['s'] ?? media.value.url,
        variants: media.value.variants,
        blurhash: media.value.blurhash,
      },
    }),
  );

  void router.push(localePath('/me/prompts/new?reverse=1'));
}

function reset(): void {
  clearForm();
  stopPolling();
  job.value = null;
  media.value = null;
  error.value = '';
  file.value = null;
  if (preview.value.startsWith('blob:')) URL.revokeObjectURL(preview.value);
  preview.value = '';
}

async function loadQuota(): Promise<void> {
  try {
    quota.value = await aiApi.quota();
  } catch {
    quota.value = null;
  }
}

onMounted(() => {
  void loadQuota();
  void api
    .getAllTags({ limit: 500 })
    .then((response) => {
      availableTags.value = response.data;
    })
    .catch(() => {
      availableTags.value = [];
    });
});

onBeforeUnmount(() => {
  stopPolling();
  if (preview.value.startsWith('blob:')) URL.revokeObjectURL(preview.value);
});
</script>

<template>
  <MeLayout>
    <header>
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-2xl font-semibold text-neutral-100">{{ t('reverse.title') }}</h1>
        <span
          v-if="quota"
          class="rounded-full border px-2.5 py-1 text-[11px] font-medium"
          :class="
            quota.unlimited || (quota.remaining ?? 0) > 0
              ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
              : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
          "
        >
          {{
            quota.unlimited
              ? t('reverse.quotaUnlimited')
              : t('reverse.quotaLabel', { remaining: quota.remaining ?? 0, total: quota.limit })
          }}
        </span>
      </div>
      <p class="mt-1 text-sm text-neutral-500">{{ t('reverse.subtitle') }}</p>
    </header>

    <div class="mt-6 grid items-stretch gap-6 lg:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1.2fr)]">
      <section class="flex h-full flex-col rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div
          class="flex min-h-80 flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition"
          :class="
            dragging
              ? 'border-sky-400/70 bg-sky-500/10'
              : 'border-white/15 bg-black/10 hover:border-white/25'
          "
          role="button"
          tabindex="0"
          @click="fileInput?.click()"
          @keydown.enter.prevent="fileInput?.click()"
          @keydown.space.prevent="fileInput?.click()"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop"
        >
          <div v-if="preview" class="flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-black/20 p-2">
            <img :src="preview" alt="" class="max-h-full max-w-full object-contain" />
          </div>
          <div v-else>
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
              <svg viewBox="0 0 24 24" fill="none" class="h-6 w-6 text-neutral-500" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.6" />
                <circle cx="8.5" cy="9" r="1.5" fill="currentColor" />
                <path d="m4 17 4.5-4.5 3 3 3-3L20 17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </div>
            <p class="mt-3 text-sm text-neutral-300">{{ t('reverse.upload') }}</p>
            <p class="mt-1.5 text-xs text-neutral-600">PNG / JPG / WebP</p>
          </div>
        </div>
        <input
          ref="fileInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          class="hidden"
          @change="onFile"
        />
        <button
          type="button"
          class="mt-4 w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!file || polling"
          @click="submitFile"
        >
          {{ polling ? t('reverse.analyzing') : job?.status === 'succeeded' ? t('reverse.retry') : t('reverse.start') }}
        </button>
        <p v-if="job?.status === 'succeeded' && media" class="mt-3 text-center text-xs text-emerald-300/80">
          {{ t('reverse.done') }}
        </p>
      </section>

      <section class="relative min-h-[34rem] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div class="space-y-4 p-5 transition" :class="{ 'pointer-events-none opacity-35': !job || polling || !!error }" :inert="!job || polling || !!error">
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-neutral-200">{{ t('reverse.result') }}</p>
              <p class="mt-1 text-xs text-neutral-500">{{ t('reverse.resultHint') }}</p>
            </div>
            <span class="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] text-neutral-400">
              {{ activeLanguage === 'en' ? t('reverse.langEn') : t('reverse.langZh') }}
            </span>
          </div>

          <div>
            <label class="text-xs text-neutral-500">{{ t('reverse.titleLabel') }}</label>
            <input
              v-model="form.title"
              class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
          <div>
            <label class="text-xs text-neutral-500">{{
              activeLanguage === 'en' ? t('reverse.promptEn') : t('reverse.promptZh')
            }}</label>
            <textarea
              v-if="activeLanguage === 'en'"
              v-model="form.promptEn"
              rows="8"
              class="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
            <textarea
              v-else
              v-model="form.promptZh"
              rows="8"
              class="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
          <div v-if="NEGATIVE_PROMPT_ENABLED">
            <label class="text-xs text-neutral-500">{{ t('reverse.negative') }}</label>
            <input
              v-model="form.negativePrompt"
              class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
          <div>
            <label class="text-xs text-neutral-500">{{ t('reverse.tags') }}</label>
            <TagPicker v-model="form.tags" :available="availableTags" class="mt-1" />
          </div>
          <div>
            <label class="text-xs text-neutral-500">{{ t('reverse.nsfw') }}</label>
            <div class="mt-1 inline-flex h-10 items-center rounded-xl border border-white/10 bg-neutral-900/80 p-1">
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

          <button
            type="button"
            class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!media || polling"
            @click="collect"
          >
            {{ t('reverse.collect') }}
          </button>
        </div>

        <div
          v-if="!job || polling || error"
          class="absolute inset-0 z-10 flex flex-col items-center justify-center bg-neutral-950/65 px-8 text-center backdrop-blur-[2px]"
        >
          <template v-if="error">
            <div class="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/20 bg-rose-500/10">
              <svg viewBox="0 0 24 24" fill="none" class="h-6 w-6 text-rose-300" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6" />
                <path d="M12 7.5v5.5M12 16.5h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
            </div>
            <p class="mt-4 text-sm font-medium text-rose-200">{{ t('reverse.failed') }}</p>
            <p class="mt-2 max-w-sm text-xs leading-5 text-neutral-400">{{ error }}</p>
            <div class="mt-5 flex items-center gap-2">
              <button
                v-if="file"
                type="button"
                class="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs text-neutral-200 transition hover:border-white/25 hover:bg-white/[0.08]"
                @click="submitFile"
              >
                {{ t('reverse.retry') }}
              </button>
              <button
                v-if="isAdmin && debugJob"
                type="button"
                class="rounded-full border border-sky-400/25 bg-sky-400/10 px-4 py-2 text-xs text-sky-200 transition hover:bg-sky-400/15"
                @click="debugOpen = true"
              >
                {{ t('reverse.aiInfo') }}
              </button>
            </div>
          </template>

          <template v-else-if="polling">
            <span class="h-10 w-10 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
            <p class="mt-5 text-sm font-medium text-neutral-200">{{ t('reverse.progress') }}</p>
            <p class="mt-2 text-xs text-neutral-400">{{ progressText }}</p>
            <div class="mt-5 h-1 w-48 overflow-hidden rounded-full bg-white/10">
              <div class="h-full w-1/2 animate-pulse rounded-full bg-sky-400" />
            </div>
          </template>

          <template v-else>
            <div class="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
              <svg viewBox="0 0 24 24" fill="none" class="h-6 w-6 text-neutral-500" aria-hidden="true">
                <path d="M12 3v4M12 17v4M3 12h4M17 12h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.6" />
              </svg>
            </div>
            <p class="mt-4 text-sm font-medium text-neutral-200">{{ t('reverse.overlayTitle') }}</p>
            <p class="mt-2 max-w-sm text-xs leading-5 text-neutral-500">{{ t('reverse.overlayHint') }}</p>
          </template>
        </div>
      </section>
    </div>
    <Teleport to="body">
      <div
        v-if="debugOpen && debugJob"
        class="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        v-backdrop-close="() => (debugOpen = false)"
      >
        <div class="max-h-[86vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl">
          <div class="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div>
              <h2 class="text-sm font-semibold text-neutral-100">{{ t('reverse.aiInfoTitle') }}</h2>
              <p class="mt-1 text-[11px] text-neutral-500">{{ t('reverse.aiInfoHint') }}</p>
            </div>
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1 text-xs text-neutral-400 hover:text-neutral-100"
              @click="debugOpen = false"
            >
              {{ t('reverse.aiInfoClose') }}
            </button>
          </div>
          <div class="border-b border-white/10 px-5 py-3 text-xs text-neutral-400">
            {{ debugJob.model || '—' }} · {{ debugJob.status }} · {{ debugJob.errorCode || '—' }}
          </div>
          <pre class="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words bg-black/30 p-5 text-[11px] leading-5 text-neutral-300">{{ debugText }}</pre>
        </div>
      </div>
    </Teleport>
  </MeLayout>
</template>
