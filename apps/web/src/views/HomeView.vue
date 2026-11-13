<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '../components/PromptCard.vue';
import PromptLightbox from '../components/PromptLightbox.vue';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import ReportDialog from '../components/ReportDialog.vue';
import TagBar from '../components/TagBar.vue';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { Prompt, PromptListParams, Tag } from '../types';

type SortMode = 'newest' | 'popular' | 'random';
type LayoutMode = 'grid' | 'masonry';
type CardSize = 's' | 'm' | 'l';

const props = defineProps<{ initialTag?: string }>();
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const queryString = (value: unknown): string => (typeof value === 'string' ? value : '');

const q = ref(queryString(route.query.q));
const sort = ref<SortMode>(
  (['newest', 'popular', 'random'] as const).includes(queryString(route.query.sort) as SortMode)
    ? (queryString(route.query.sort) as SortMode)
    : 'newest',
);
const layout = ref<LayoutMode>(
  localStorage.getItem('promptai.layout') === 'grid' ? 'grid' : 'masonry',
);
const cardSize = ref<CardSize>(
  (['s', 'm', 'l'] as const).includes(
    localStorage.getItem('promptai.cardSize') as CardSize,
  )
    ? (localStorage.getItem('promptai.cardSize') as CardSize)
    : 'm',
);
const seed = ref<string | undefined>(queryString(route.query.seed) || undefined);
const tags = ref<Tag[]>([]);
const selected = ref<string[]>(
  props.initialTag ? [props.initialTag] : queryString(route.query.tags).split(',').filter(Boolean),
);

const items = ref<Prompt[]>([]);
const cursor = ref<string | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const hasMore = ref(true);
const selectedIndex = ref<number | null>(null);
const reportTarget = ref<string | null>(null);
const suggestions = ref<Tag[]>([]);
const showSuggestions = ref(false);
const sentinel = ref<HTMLElement | null>(null);

let observer: IntersectionObserver | null = null;
let searchTimer: number | undefined;
let requestId = 0;

const selectedPrompt = computed(() =>
  selectedIndex.value === null ? null : (items.value[selectedIndex.value] ?? null),
);
const selectedTagObjects = computed(() =>
  selected.value.map(
    (slug) =>
      tags.value.find((tag) => tag.slug === slug) ?? {
        id: slug,
        slug,
        nameZh: slug,
        nameEn: null,
        category: null,
        status: 'active' as const,
        usageCount: 0,
      },
  ),
);
const cardLayoutClass = computed(() => {
  const gap = cardSize.value === 's' ? 'gap-3' : cardSize.value === 'l' ? 'gap-5' : 'gap-4';
  if (layout.value === 'masonry') {
    if (cardSize.value === 's') return `columns-3 ${gap} md:columns-4 xl:columns-6 2xl:columns-7`;
    if (cardSize.value === 'l') return `columns-1 ${gap} sm:columns-2 xl:columns-3 2xl:columns-4`;
    return `columns-2 ${gap} md:columns-3 xl:columns-4 2xl:columns-5`;
  }

  if (cardSize.value === 's') {
    return `grid grid-cols-3 ${gap} md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-7`;
  }
  if (cardSize.value === 'l') {
    return `grid grid-cols-1 ${gap} sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4`;
  }
  return `grid grid-cols-2 ${gap} md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5`;
});

const loadingGridClass = computed(() => {
  if (cardSize.value === 's') return 'grid grid-cols-3 gap-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-7';
  if (cardSize.value === 'l') return 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4';
  return 'grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5';
});

const tagOptions = computed(() => {
  const merged = new Map(tags.value.map((tag) => [tag.slug, tag]));
  for (const tag of selectedTagObjects.value) merged.set(tag.slug, tag);
  return [...merged.values()];
});

usePageHead(() => ({
  title: `${t('app.name')} · ${selectedTagObjects.value[0]?.nameZh || t('home.title')}`,
  description: t('home.subtitle'),
}));

function syncUrl(): void {
  const query: Record<string, string> = {};
  if (q.value) query.q = q.value;
  if (selected.value.length > 0) query.tags = selected.value.join(',');
  if (sort.value !== 'newest') query.sort = sort.value;
  if (sort.value === 'random' && seed.value) query.seed = seed.value;

  void router.replace({ path: route.path, query });
}

async function load(reset = true): Promise<void> {
  if (reset && loading.value) return;
  if (!reset && (loadingMore.value || !hasMore.value)) return;

  const currentRequest = ++requestId;
  if (reset) {
    loading.value = true;
    error.value = '';
  } else {
    loadingMore.value = true;
  }

  if (sort.value === 'random' && !seed.value) {
    seed.value = Math.random().toString(36).slice(2, 10);
  }

  const params: PromptListParams = {
    limit: 24,
    cursor: reset ? undefined : (cursor.value ?? undefined),
    q: q.value || undefined,
    tags: selected.value.join(',') || undefined,
    tagMode: 'any',
    sort: sort.value,
    seed: sort.value === 'random' ? seed.value : undefined,
  };

  try {
    const page = await api.getPrompts(params);
    if (currentRequest !== requestId) return;

    items.value = reset ? page.data : [...items.value, ...page.data];
    cursor.value = page.nextCursor;
    hasMore.value = Boolean(page.nextCursor);
    if (page.seed) seed.value = page.seed;
  } catch {
    if (currentRequest === requestId && reset) {
      error.value = t('home.error');
      hasMore.value = false;
    }
  } finally {
    if (currentRequest === requestId) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

async function loadTags(): Promise<void> {
  try {
    const response = await api.getPopularTags(30);
    tags.value = response.data;
  } catch {
    tags.value = [];
  }
}

function handleSearchInput(): void {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    syncUrl();
    void load(true);

    if (q.value.trim().length >= 1) {
      void api
        .suggestTags(q.value.trim(), 6)
        .then((response) => {
          suggestions.value = response.data;
          showSuggestions.value = response.data.length > 0;
        })
        .catch(() => {
          suggestions.value = [];
        });
    } else {
      suggestions.value = [];
      showSuggestions.value = false;
    }
  }, 300);
}

function pickSuggestion(tag: Tag): void {
  q.value = locale.value === 'en' ? tag.nameEn || tag.nameZh : tag.nameZh;
  showSuggestions.value = false;
  void load(true);
}

function toggleTag(slug: string): void {
  selected.value = selected.value.includes(slug)
    ? selected.value.filter((item) => item !== slug)
    : [...selected.value, slug];
  syncUrl();
  void load(true);
}

function clearTags(): void {
  selected.value = [];
  syncUrl();
  void load(true);
}

function setSort(value: string): void {
  sort.value = value === 'popular' || value === 'random' ? value : 'newest';
  if (sort.value === 'random') seed.value = Math.random().toString(36).slice(2, 10);
  syncUrl();
  void load(true);
}

function setLayout(value: LayoutMode): void {
  const scrollY = window.scrollY;
  layout.value = value;
  localStorage.setItem('promptai.layout', value);
  void nextTick(() => window.scrollTo({ top: scrollY }));
}

function setCardSize(value: CardSize): void {
  const scrollY = window.scrollY;
  cardSize.value = value;
  localStorage.setItem('promptai.cardSize', value);
  void nextTick(() => window.scrollTo({ top: scrollY }));
}

function openAt(index: number): void {
  selectedIndex.value = index;
}

function closeLightbox(): void {
  selectedIndex.value = null;
}

function prevPrompt(): void {
  if (selectedIndex.value === null) return;
  if (selectedIndex.value > 0) selectedIndex.value -= 1;
}

function nextPrompt(): void {
  if (selectedIndex.value === null) return;
  if (selectedIndex.value < items.value.length - 1) selectedIndex.value += 1;
}

async function toggleFavorite(prompt: Prompt): Promise<void> {
  if (!auth.user) {
    await router.push(localePath('/login'));
    return;
  }

  try {
    if (prompt.favorited) {
      await api.unfavorite(prompt.id);
    } else {
      await api.favorite(prompt.id);
    }

    prompt.favorited = !prompt.favorited;
    prompt.favoritesCount += prompt.favorited ? 1 : -1;
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function sharePrompt(prompt: Prompt): Promise<void> {
  const url = `${window.location.origin}/i/${prompt.shortCode}`;
  try {
    await navigator.clipboard.writeText(url);
    toast.push(t('detail.shareCopied'));
  } catch {
    toast.push(url);
  }
}

function onMountedObserver(): void {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting && hasMore.value && !loading.value) {
        void load(false);
      }
    },
    { rootMargin: '600px' },
  );

  if (sentinel.value) observer.observe(sentinel.value);
}

onMounted(() => {
  void loadTags();
  void load(true);
  onMountedObserver();
});

onBeforeUnmount(() => {
  observer?.disconnect();
  window.clearTimeout(searchTimer);
});

watch(
  () => props.initialTag,
  (value) => {
    if (!value) return;
    selected.value = [value];
    syncUrl();
    void load(true);
  },
);

watch(
  () => [auth.user?.id, auth.user?.nsfwPref],
  () => {
    void load(true);
  },
);
</script>

<template>
  <section class="relative mx-auto w-full px-4 pb-20 pt-0 sm:px-6 lg:px-8 2xl:px-12">
    <div class="pointer-events-none absolute inset-x-0 top-0 z-0 h-[500px] overflow-hidden">
      <HeroArtBackground />
    </div>

    <div class="relative z-10 pt-10">
      <header class="max-w-3xl">
          <p class="text-xs uppercase tracking-[0.3em] text-sky-300/80">PROMPT-AI.ART</p>
          <h1 class="mt-3 text-4xl font-semibold text-neutral-100 sm:text-5xl">
            {{ t('home.title') }}
          </h1>
          <p class="mt-3 text-sm leading-7 text-neutral-400">{{ t('home.subtitle') }}</p>
        </header>

        <div class="mt-8 space-y-4">
      <div class="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div class="relative flex-1">
          <input
            v-model="q"
            type="search"
            :placeholder="t('home.searchPlaceholder')"
            class="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            @input="handleSearchInput"
            @focus="showSuggestions = suggestions.length > 0"
          />
          <div
            v-if="showSuggestions && suggestions.length > 0"
            class="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl backdrop-blur"
          >
            <button
              v-for="tag in suggestions"
              :key="tag.id"
              type="button"
              class="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-neutral-300 transition hover:bg-white/5"
              @mousedown.prevent="pickSuggestion(tag)"
            >
              <span>#{{ locale === 'en' ? tag.nameEn || tag.nameZh : tag.nameZh }}</span>
              <span class="text-xs text-neutral-600">{{ tag.usageCount }}</span>
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            :value="sort"
            class="rounded-2xl border border-white/10 bg-neutral-900 px-3 py-3 text-sm text-neutral-300 outline-none focus:border-sky-400/50"
            @change="setSort(($event.target as HTMLSelectElement).value)"
          >
            <option value="newest">{{ t('home.newest') }}</option>
            <option value="popular">{{ t('home.popular') }}</option>
            <option value="random">{{ t('home.random') }}</option>
          </select>

          <div class="flex rounded-2xl border border-white/10 p-1">
            <button
              type="button"
              class="rounded-xl px-3 py-1.5 text-xs transition"
              :class="layout === 'grid' ? 'bg-white/10 text-white' : 'text-neutral-500'"
              @click="setLayout('grid')"
            >
              {{ t('home.grid') }}
            </button>
            <button
              type="button"
              class="rounded-xl px-3 py-1.5 text-xs transition"
              :class="layout === 'masonry' ? 'bg-white/10 text-white' : 'text-neutral-500'"
              @click="setLayout('masonry')"
            >
              {{ t('home.masonry') }}
            </button>
          </div>

          <div class="flex rounded-2xl border border-white/10 p-1" aria-label="Card size">
            <button
              v-for="size in (['s', 'm', 'l'] as const)"
              :key="size"
              type="button"
              class="rounded-xl px-2.5 py-1.5 text-xs uppercase transition"
              :class="cardSize === size ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'"
              @click="setCardSize(size)"
            >
              {{ size }}
            </button>
          </div>
        </div>
      </div>

      <TagBar :tags="tagOptions" :selected="selected" @toggle="toggleTag" @clear="clearTags" />

          <p v-if="!auth.user" class="text-xs text-neutral-600">{{ t('home.nsfwHint') }}</p>
        </div>
    </div>

    <div v-if="loading" class="relative z-10 mt-8" :class="loadingGridClass">
      <div
        v-for="index in 10"
        :key="index"
        class="animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
      >
        <div class="aspect-[4/3] rounded-t-2xl bg-white/[0.04]" />
        <div class="space-y-2 p-3">
          <div class="h-3 w-3/4 rounded bg-white/[0.05]" />
          <div class="h-3 w-1/3 rounded bg-white/[0.04]" />
        </div>
      </div>
    </div>

    <div
      v-else-if="error"
      class="relative z-10 mt-10 rounded-2xl border border-rose-400/20 bg-rose-500/5 p-8 text-center"
    >
      <p class="text-sm text-rose-200">{{ error }}</p>
      <button
        type="button"
        class="mt-4 rounded-full border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
        @click="load(true)"
      >
        {{ t('home.retry') }}
      </button>
    </div>

    <div
      v-else-if="items.length === 0"
      class="relative z-10 mt-10 rounded-2xl border border-white/10 p-12 text-center"
    >
      <p class="text-lg text-neutral-300">{{ t('home.empty') }}</p>
      <p class="mt-2 text-sm text-neutral-500">{{ t('home.emptyHint') }}</p>
    </div>

    <div
      v-else
      class="relative z-10 mt-8"
      :class="cardLayoutClass"
    >
      <div
        v-for="(prompt, index) in items"
        :key="prompt.id"
        :class="layout === 'masonry' ? 'mb-4 break-inside-avoid' : ''"
      >
        <PromptCard :prompt="prompt" :masonry="layout === 'masonry'" @open="openAt(index)" />
      </div>
    </div>

    <div ref="sentinel" class="h-10" />
    <p v-if="loadingMore" class="py-6 text-center text-xs text-neutral-500">
      {{ t('home.loading') }}
    </p>
    <p v-else-if="!hasMore && items.length > 0" class="py-8 text-center text-xs text-neutral-600">
      {{ t('home.end') }}
    </p>

    <PromptLightbox
      v-if="selectedPrompt"
      :prompt="selectedPrompt"
      :has-prev="(selectedIndex ?? 0) > 0"
      :has-next="(selectedIndex ?? 0) < items.length - 1"
      @close="closeLightbox"
      @prev="prevPrompt"
      @next="nextPrompt"
      @favorite="toggleFavorite(selectedPrompt)"
      @share="sharePrompt(selectedPrompt)"
      @report="reportTarget = selectedPrompt.id"
    />

    <ReportDialog
      v-if="reportTarget"
      :prompt-id="reportTarget"
      @close="reportTarget = null"
      @submitted="reportTarget = null"
    />
  </section>
</template>
