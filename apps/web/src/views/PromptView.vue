<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PromptInfo from '../components/PromptInfo.vue';
import PromptMedia from '../components/PromptMedia.vue';
import ReportDialog from '../components/ReportDialog.vue';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { Prompt } from '../types';

const props = defineProps<{ identifier: string }>();
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const prompt = ref<Prompt | null>(null);
const loading = ref(true);
const error = ref('');
const reportTarget = ref<string | null>(null);

const title = computed(() => prompt.value?.title || prompt.value?.promptZh || t('app.name'));

usePageHead(() => ({
  title: `${title.value} · ${t('app.name')}`,
  description: prompt.value?.promptZh || prompt.value?.promptEn || t('home.subtitle'),
  image: prompt.value?.media[0]?.url,
  type: 'article',
  canonical: `${window.location.origin}${localePath(`/p/${prompt.value?.slug ?? ''}`)}`,
}));

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const response = await api.getPrompt(props.identifier);
    prompt.value = response.prompt;
  } catch {
    prompt.value = null;
    error.value = t('notFound.body');
  } finally {
    loading.value = false;
  }
}

async function toggleFavorite(): Promise<void> {
  if (!prompt.value) return;

  if (!auth.user) {
    await router.push({ path: localePath('/login'), query: { redirect: route.fullPath } });
    return;
  }

  try {
    if (prompt.value.favorited) {
      await api.unfavorite(prompt.value.id);
    } else {
      await api.favorite(prompt.value.id);
    }
    prompt.value.favorited = !prompt.value.favorited;
    prompt.value.favoritesCount += prompt.value.favorited ? 1 : -1;
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function share(): Promise<void> {
  if (!prompt.value) return;
  const url = `${window.location.origin}/i/${prompt.value.shortCode}`;
  try {
    await navigator.clipboard.writeText(url);
    toast.push(t('detail.shareCopied'));
  } catch {
    toast.push(url);
  }
}

watch(
  () => props.identifier,
  () => void load(),
  { immediate: true },
);
</script>

<template>
  <section class="mx-auto w-full px-4 py-10 sm:px-6 lg:px-8 2xl:px-12">
    <RouterLink
      :to="localePath('/gallery')"
      class="text-xs text-neutral-500 transition hover:text-neutral-300"
    >
      ← {{ t('nav.gallery') }}
    </RouterLink>

    <div
      v-if="loading"
      class="mt-8 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03] p-8"
    >
      <div class="h-64 rounded-xl bg-white/[0.04]" />
    </div>

    <div
      v-else-if="error || !prompt"
      class="mt-10 rounded-2xl border border-white/10 p-12 text-center"
    >
      <h1 class="text-2xl text-neutral-200">{{ t('notFound.title') }}</h1>
      <p class="mt-2 text-sm text-neutral-500">{{ error }}</p>
      <RouterLink
        :to="localePath('/gallery')"
        class="mt-6 inline-block rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
      >
        {{ t('notFound.home') }}
      </RouterLink>
    </div>

    <div v-else class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(24rem,0.9fr)]">
      <PromptMedia :prompt="prompt" variant="l" />
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <PromptInfo
          :prompt="prompt"
          @favorite="toggleFavorite"
          @share="share"
          @report="reportTarget = prompt.id"
        />
      </div>
    </div>

    <ReportDialog
      v-if="reportTarget"
      :prompt-id="reportTarget"
      @close="reportTarget = null"
      @submitted="reportTarget = null"
    />
  </section>
</template>
