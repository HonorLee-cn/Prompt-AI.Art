<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '../components/PromptCard.vue';
import PromptLightbox from '../components/PromptLightbox.vue';
import ReportDialog from '../components/ReportDialog.vue';
import HeroArtBackground from '../components/HeroArtBackground.vue';
import TagBar from '../components/TagBar.vue';
import { usePageHead } from '../composables/useHead';
import { api } from '../lib/api';
import { localizedTagName } from '../lib/tagLabel';
import { isUuid } from '../lib/uuid';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { Prompt, PromptListParams, PublicProfile, Tag } from '../types';

type SortMode = 'newest' | 'popular' | 'random';
type LayoutMode = 'grid' | 'masonry';
type CardSize = 's' | 'm' | 'l';

const props = defineProps<{ username: string }>();
const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const queryString = (value: unknown): string => (typeof value === 'string' ? value : '');

const q = ref(queryString(route.query.q));
const tags = ref<Tag[]>([]);
const selected = ref<string[]>(queryString(route.query.tags).split(',').filter(Boolean));
const suggestions = ref<Tag[]>([]);
const showSuggestions = ref(false);

const profile = ref<PublicProfile | null>(null);
const profileLoading = ref(true);
const profileNotFound = ref(false);

const sort = ref<SortMode>('newest');
const sortOpen = ref(false);
const sortRef = ref<HTMLElement | null>(null);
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
const seed = ref<string | undefined>(undefined);

const items = ref<Prompt[]>([]);
const cursor = ref<string | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const promptsLoadFailed = ref(false);
const hasMore = ref(true);
const selectedIndex = ref<number | null>(null);
const reportTarget = ref<string | null>(null);
const sentinel = ref<HTMLElement | null>(null);

let observer: IntersectionObserver | null = null;
let searchTimer: number | undefined;
let requestId = 0;

const displayName = computed(
  () => profile.value?.nickname || profile.value?.username || t('userProfile.title'),
);

const websiteLink = computed(() => {
  const raw = profile.value?.website?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return {
      href: url.toString(),
      label: url.hostname.replace(/^www\./, ''),
    };
  } catch {
    return null;
  }
});

const selectedPrompt = computed(() =>
  selectedIndex.value === null ? null : (items.value[selectedIndex.value] ?? null),
);

const cardLayoutClass = computed(() => {
  const gap = cardSize.value === 's' ? 'gap-2' : cardSize.value === 'l' ? 'gap-4' : 'gap-3';
  if (layout.value === 'masonry') {
    if (cardSize.value === 's') return `columns-4 ${gap} md:columns-5 xl:columns-7 2xl:columns-8`;
    if (cardSize.value === 'l') return `columns-2 ${gap} md:columns-3 xl:columns-4 2xl:columns-5`;
    return `columns-3 ${gap} md:columns-4 xl:columns-6 2xl:columns-7`;
  }
  if (cardSize.value === 's') {
    return `grid grid-cols-4 ${gap} md:grid-cols-5 xl:grid-cols-7 2xl:grid-cols-8`;
  }
  if (cardSize.value === 'l') {
    return `grid grid-cols-2 ${gap} md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5`;
  }
  return `grid grid-cols-3 ${gap} md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-7`;
});

const sortOptions = computed<Array<{ value: SortMode; label: string }>>(() => [
  { value: 'newest', label: t('home.newest') },
  { value: 'popular', label: t('home.popular') },
  { value: 'random', label: t('home.random') },
]);

const sortLabel = computed(
  () => sortOptions.value.find((option) => option.value === sort.value)?.label ?? '',
);

const tagOptions = computed(() => {
  const merged = new Map(tags.value.map((tag) => [tag.slug, tag]));
  for (const slug of selected.value) {
    if (!merged.has(slug)) {
      merged.set(slug, {
        id: slug,
        slug,
        nameZh: slug,
        nameEn: null,
        category: null,
        status: 'active',
        usageCount: 0,
      });
    }
  }
  return [...merged.values()];
});

const listFiltered = computed(() => Boolean(q.value.trim() || selected.value.length > 0));

usePageHead(() => ({
  title: `${displayName.value} · ${t('app.name')}`,
  description: profile.value?.bio || t('userProfile.subtitle', { name: displayName.value }),
}));

function routeProfileKey(): string {
  return props.username.trim();
}

async function redirectToCanonicalUsername(canonical: string): Promise<void> {
  const target = localePath(`/u/${canonical}`);
  if (router.currentRoute.value.path !== target) {
    await router.replace(target);
  }
}

async function loadProfile(): Promise<void> {
  const key = routeProfileKey();
  if (!key) {
    profile.value = null;
    profileNotFound.value = true;
    profileLoading.value = false;
    return;
  }

  profileLoading.value = true;
  profileNotFound.value = false;
  try {
    const response = await api.getUserProfile(key);
    profile.value = response.user;
    const canonical = response.user.username;
    if (isUuid(key) || key !== canonical) {
      await redirectToCanonicalUsername(canonical);
    }
    await loadUserTags();
  } catch {
    profile.value = null;
    profileNotFound.value = true;
  } finally {
    profileLoading.value = false;
  }
}

function syncUrl(): void {
  const query: Record<string, string> = {};
  if (q.value) query.q = q.value;
  if (selected.value.length > 0) query.tags = selected.value.join(',');
  if (sort.value !== 'newest') query.sort = sort.value;
  if (sort.value === 'random' && seed.value) query.seed = seed.value;

  void router.replace({ path: route.path, query });
}

async function loadUserTags(): Promise<void> {
  const key = profile.value?.username ?? props.username.trim();
  if (!key) {
    tags.value = [];
    return;
  }
  try {
    tags.value = (await api.getUserTags(key, 50)).data;
  } catch {
    tags.value = [];
  }
}

function handleSearchInput(): void {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    syncUrl();
    void loadPrompts(true);

    if (q.value.trim().length >= 1) {
      const needle = q.value.trim().toLowerCase();
      suggestions.value = tags.value
        .filter((tag) => {
          const zh = tag.nameZh.toLowerCase();
          const en = (tag.nameEn ?? '').toLowerCase();
          return (
            zh.includes(needle) || en.includes(needle) || tag.slug.toLowerCase().includes(needle)
          );
        })
        .slice(0, 6);
      showSuggestions.value = suggestions.value.length > 0;
    } else {
      suggestions.value = [];
      showSuggestions.value = false;
    }
  }, 300);
}

function pickSuggestion(tag: Tag): void {
  q.value = localizedTagName(tag, locale.value);
  showSuggestions.value = false;
  syncUrl();
  void loadPrompts(true);
}

function toggleTag(slug: string): void {
  selected.value = selected.value.includes(slug)
    ? selected.value.filter((item) => item !== slug)
    : [...selected.value, slug];
  syncUrl();
  void loadPrompts(true);
}

function clearTags(): void {
  selected.value = [];
  syncUrl();
  void loadPrompts(true);
}

async function loadPrompts(reset = true): Promise<void> {
  if (!profile.value) return;
  // A filter/NSFW change must supersede an in-flight request instead of
  // being ignored; requestId below discards the stale response.
  if (!reset && (loadingMore.value || !hasMore.value)) return;

  const currentRequest = ++requestId;
  if (reset) {
    loading.value = true;
    promptsLoadFailed.value = false;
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
    const username = profile.value?.username ?? props.username;
    const page = await api.getUserPrompts(username, params);
    if (currentRequest !== requestId) return;

    items.value = reset ? page.data : [...items.value, ...page.data];
    cursor.value = page.nextCursor;
    hasMore.value = Boolean(page.nextCursor);
    if (page.seed) seed.value = page.seed;
  } catch {
    if (currentRequest === requestId && reset) {
      promptsLoadFailed.value = true;
      hasMore.value = false;
    }
  } finally {
    if (currentRequest === requestId) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function setSort(value: string): void {
  sortOpen.value = false;
  sort.value = value === 'popular' || value === 'random' ? value : 'newest';
  if (sort.value === 'random') seed.value = Math.random().toString(36).slice(2, 10);
  syncUrl();
  void loadPrompts(true);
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

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') sortOpen.value = false;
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

function onDocumentPointerDown(event: PointerEvent): void {
  if (!sortOpen.value) return;
  const target = event.target;
  if (target instanceof Node && sortRef.value?.contains(target)) return;
  sortOpen.value = false;
}

function onMountedObserver(): void {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting && hasMore.value && !loading.value && !loadingMore.value) {
        void loadPrompts(false);
      }
    },
    { rootMargin: '600px' },
  );

  if (sentinel.value) observer.observe(sentinel.value);
}

onMounted(() => {
  void loadProfile().then(() => {
    if (profile.value) void loadPrompts(true);
  });
  onMountedObserver();
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onDocumentKeyDown);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  window.clearTimeout(searchTimer);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onDocumentKeyDown);
});

watch(
  () => props.username,
  () => {
    items.value = [];
    cursor.value = null;
    hasMore.value = true;
    selectedIndex.value = null;
    void loadProfile().then(() => {
      if (profile.value) void loadPrompts(true);
    });
  },
);

watch(
  () => [auth.user?.id, auth.user?.nsfwPref],
  () => {
    if (profile.value) void loadPrompts(true);
  },
);
</script>

<template>
  <section class="relative mx-auto w-full px-4 pb-20 pt-0 sm:px-6 lg:px-8 2xl:px-12">
    <div class="pointer-events-none absolute inset-x-0 top-0 z-0 h-[500px] overflow-hidden">
      <HeroArtBackground />
    </div>

    <div class="relative z-20 mx-auto w-full max-w-[1400px] pt-10">
    <div v-if="profileLoading" class="animate-pulse space-y-6">
      <div class="flex gap-4">
        <div class="h-20 w-20 rounded-2xl bg-white/[0.05]" />
        <div class="flex-1 space-y-3 pt-2">
          <div class="h-6 w-48 rounded bg-white/[0.05]" />
          <div class="h-3 w-64 rounded bg-white/[0.04]" />
        </div>
      </div>
    </div>

    <div
      v-else-if="profileNotFound"
      class="relative z-10 mx-auto max-w-lg rounded-2xl border border-white/10 p-12 text-center"
    >
      <p class="text-lg text-neutral-300">{{ t('userProfile.notFound') }}</p>
      <RouterLink
        :to="localePath('/gallery')"
        class="mt-6 inline-block rounded-full bg-sky-500 px-5 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400"
      >
        {{ t('userProfile.backGallery') }}
      </RouterLink>
    </div>

    <template v-else-if="profile">
      <header
        class="rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.04] via-transparent to-sky-500/[0.05] p-6 sm:p-8"
      >
        <div class="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div
            class="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/30 text-2xl font-semibold text-sky-200"
          >
            <img
              v-if="profile.avatarUrl"
              :src="profile.avatarUrl"
              :alt="displayName"
              class="h-full w-full object-cover"
            />
            <span v-else>{{ displayName.slice(0, 1).toUpperCase() }}</span>
          </div>

          <div class="min-w-0 flex-1">
            <h1 class="text-3xl font-semibold text-neutral-100">{{ displayName }}</h1>
            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span class="text-neutral-500">@{{ profile.username }}</span>
              <a
                v-if="websiteLink"
                :href="websiteLink.href"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-sky-300/90 transition hover:text-sky-200"
              >
                {{ websiteLink.label }}
                <span class="text-[10px] text-neutral-600">↗</span>
              </a>
            </div>

            <p v-if="profile.bio" class="mt-4 max-w-2xl text-sm leading-7 text-neutral-300">
              {{ profile.bio }}
            </p>
          </div>
        </div>
      </header>

      <div class="mt-8 space-y-4">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div class="relative flex-1">
            <input
              v-model="q"
              type="search"
              :placeholder="t('home.searchPlaceholder')"
              class="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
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
                <span>#{{ localizedTagName(tag, locale) }}</span>
                <span class="text-xs text-neutral-600">{{ tag.usageCount }}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div ref="sortRef" class="relative">
              <button
                type="button"
                class="flex h-11 min-w-[7.5rem] items-center justify-between gap-3 rounded-2xl border border-white/10 bg-neutral-900/80 px-3 text-sm text-neutral-300 transition hover:border-white/20"
                @click="sortOpen = !sortOpen"
              >
                <span>{{ sortLabel }}</span>
                <span class="text-neutral-500">▾</span>
              </button>
              <div
                v-if="sortOpen"
                class="absolute right-0 z-40 mt-2 w-40 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 p-1.5 shadow-2xl"
              >
                <button
                  v-for="option in sortOptions"
                  :key="option.value"
                  type="button"
                  class="flex w-full rounded-xl px-3 py-2 text-left text-sm transition"
                  :class="
                    sort === option.value
                      ? 'bg-sky-400/10 text-sky-100'
                      : 'text-neutral-400 hover:bg-white/5'
                  "
                  @click="setSort(option.value)"
                >
                  {{ option.label }}
                </button>
              </div>
            </div>

            <div class="flex h-11 rounded-2xl border border-white/10 bg-neutral-900/80 p-[3px]">
              <button
                type="button"
                class="h-9 rounded-xl px-3 text-xs transition"
                :class="layout === 'grid' ? 'bg-sky-400/10 text-sky-100' : 'text-neutral-400'"
                @click="setLayout('grid')"
              >
                {{ t('home.grid') }}
              </button>
              <button
                type="button"
                class="h-9 rounded-xl px-3 text-xs transition"
                :class="layout === 'masonry' ? 'bg-sky-400/10 text-sky-100' : 'text-neutral-400'"
                @click="setLayout('masonry')"
              >
                {{ t('home.masonry') }}
              </button>
            </div>

            <div
              class="flex h-11 rounded-2xl border border-white/10 bg-neutral-900/80 p-[3px]"
              :aria-label="t('home.layout')"
            >
              <button
                v-for="size in (['s', 'm', 'l'] as const)"
                :key="size"
                type="button"
                class="h-9 rounded-xl px-2.5 text-xs uppercase transition"
                :class="cardSize === size ? 'bg-sky-400/10 text-sky-100' : 'text-neutral-400'"
                @click="setCardSize(size)"
              >
                {{ size }}
              </button>
            </div>
          </div>
        </div>

        <TagBar :tags="tagOptions" :selected="selected" @toggle="toggleTag" @clear="clearTags" />
      </div>

      <p v-if="!auth.user" class="mt-3 text-xs text-neutral-600">{{ t('home.nsfwHint') }}</p>

      <div v-if="loading" class="relative z-10 mt-8 grid grid-cols-3 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <div
          v-for="index in 8"
          :key="index"
          class="animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
        >
          <div class="aspect-[4/3] rounded-t-2xl bg-white/[0.04]" />
        </div>
      </div>

      <div
        v-else-if="promptsLoadFailed"
        class="relative z-10 mt-8 rounded-2xl border border-rose-400/20 bg-rose-500/5 p-8 text-center"
      >
        <p class="text-sm text-rose-200">{{ t('home.error') }}</p>
        <button
          type="button"
          class="mt-4 rounded-full border border-white/10 px-4 py-2 text-sm"
          @click="loadPrompts(true)"
        >
          {{ t('home.retry') }}
        </button>
      </div>

      <div
        v-else-if="items.length === 0"
        class="relative z-10 mt-8 rounded-2xl border border-white/10 p-12 text-center"
      >
        <p class="text-lg text-neutral-300">
          {{ listFiltered ? t('home.empty') : t('userProfile.empty') }}
        </p>
        <p v-if="listFiltered" class="mt-2 text-sm text-neutral-500">{{ t('home.emptyHint') }}</p>
      </div>

      <div v-else class="relative z-10 mt-8" :class="cardLayoutClass">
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
    </template>

    </div>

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