<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import MeLayout from '../components/MeLayout.vue';
import TagPicker from '../components/TagPicker.vue';
import { ApiError, aiApi, api } from '../lib/api';
import { localePath } from '../router';
import type { AiJob, MediaUpload, Tag } from '../types';

const { t, locale } = useI18n();
const router = useRouter();

const fileInput = ref<HTMLInputElement | null>(null);
const file = ref<File | null>(null);
const preview = ref('');
const dragging = ref(false);
const job = ref<AiJob | null>(null);
const media = ref<MediaUpload | null>(null);
const polling = ref(false);
const error = ref('');
const availableTags = ref<Tag[]>([]);

const activeLanguage = computed<'zh' | 'en'>(() =>
  String(locale.value).toLowerCase().startsWith('en') ? 'en' : 'zh',
);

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
  polling.value = true;

  try {
    const response = await request;
    job.value = response.job;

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
      polling.value = false;
    } else {
      poll();
    }
  } catch (caught) {
    error.value = errorText(caught);
    polling.value = false;
  }
}

function applyFile(selected: File): void {
  file.value = selected;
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
  if (!file.value) return;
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
  stopPolling();
  job.value = null;
  media.value = null;
  error.value = '';
  file.value = null;
  if (preview.value.startsWith('blob:')) URL.revokeObjectURL(preview.value);
  preview.value = '';
}

onMounted(() => {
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
      <h1 class="text-2xl font-semibold text-neutral-100">{{ t('reverse.title') }}</h1>
      <p class="mt-1 text-sm text-neutral-500">{{ t('reverse.subtitle') }}</p>
    </header>

    <div
      v-if="error && !job"
      class="mt-5 rounded-2xl border border-rose-400/20 bg-rose-500/5 p-4 text-sm text-rose-200"
    >
      {{ error }}
    </div>

    <div v-if="!job" class="mt-6 max-w-2xl">
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
        <div
          class="flex min-h-60 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition"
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
          <div v-if="preview" class="w-full overflow-hidden rounded-xl">
            <img :src="preview" alt="" class="mx-auto max-h-72 w-full object-contain" />
          </div>
          <div v-else>
            <p class="text-sm text-neutral-300">{{ t('reverse.upload') }}</p>
            <p class="mt-2 text-xs text-neutral-600">PNG / JPG / WebP</p>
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
          class="mt-4 w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 disabled:opacity-50"
          :disabled="!file"
          @click="submitFile"
        >
          {{ t('reverse.start') }}
        </button>
      </div>
    </div>

    <div v-else class="mt-6 space-y-5">
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
            <p class="text-sm text-neutral-300">
              {{
                polling
                  ? t('reverse.analyzing')
                  : job.status === 'succeeded'
                    ? t('reverse.done')
                    : t('reverse.failed')
              }}
            </p>
            <span
              v-if="job.cached"
              class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-200"
            >
              {{ t('reverse.cached') }}
            </span>
          </div>
          <button
            type="button"
            class="text-xs text-neutral-500 hover:text-neutral-300"
            @click="reset"
          >
            {{ t('reverse.retry') }}
          </button>
        </div>

        <div class="mt-3 flex gap-2 text-[10px] text-neutral-600">
          <span :class="job.status !== 'queued' ? 'text-sky-300' : ''">1 上传</span>
          <span>→</span>
          <span
            :class="job.status === 'running' || job.status === 'succeeded' ? 'text-sky-300' : ''"
            >2 AI 分析</span
          >
          <span>→</span>
          <span :class="job.status === 'succeeded' ? 'text-sky-300' : ''">3 完成</span>
        </div>
      </div>

      <div
        v-if="error"
        class="rounded-2xl border border-rose-400/20 bg-rose-500/5 p-5 text-sm text-rose-200"
      >
        {{ error }}
      </div>

      <div
        v-else-if="polling"
        class="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-sm text-neutral-400"
      >
        <span
          class="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent"
        />
        {{ t('reverse.analyzing') }}
      </div>

      <div
        v-else-if="job.status === 'succeeded'"
        class="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]"
      >
        <div v-if="media" class="overflow-hidden rounded-2xl border border-white/10">
          <img :src="media.variants['m'] ?? media.url" alt="" class="w-full object-cover" />
        </div>

        <div class="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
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
              rows="4"
              class="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
            <textarea
              v-else
              v-model="form.promptZh"
              rows="4"
              class="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm leading-6 text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </div>
          <div>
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
            <div
              class="mt-1 inline-flex h-10 items-center rounded-xl border border-white/10 bg-neutral-900/80 p-1"
            >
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
            class="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-medium text-neutral-950 hover:bg-sky-400"
            @click="collect"
          >
            {{ t('reverse.collect') }}
          </button>
        </div>
      </div>
    </div>
  </MeLayout>
</template>
