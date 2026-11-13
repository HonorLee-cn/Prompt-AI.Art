<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { localePath, switchLocalePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import TechDotField from './TechDotField.vue';

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const isEnglish = computed(() => locale.value === 'en');
const displayName = computed(() => auth.user?.nickname || auth.user?.username || '');

async function switchLanguage(): Promise<void> {
  const next = isEnglish.value ? 'zh-CN' : 'en';
  await router.push({ path: switchLocalePath(route.path, next), query: route.query });
}

async function toggleNsfw(): Promise<void> {
  if (!auth.user) {
    await router.push(localePath('/login'));
    return;
  }

  try {
    if (!auth.user.nsfwPref && !window.confirm(t('nsfw.confirm'))) return;
    await auth.setNsfw(!auth.user.nsfwPref);
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function logout(): Promise<void> {
  try {
    await auth.logout();
    await router.push(localePath('/'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}
</script>

<template>
  <header
    class="sticky top-0 z-40 border-b border-white/5 bg-neutral-950/75 backdrop-blur-xl"
  >
    <div class="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <TechDotField />
      <div class="absolute inset-0 bg-white/[0.015] backdrop-blur-[2px]" aria-hidden="true" />
    </div>

    <div
      class="relative z-10 mx-auto flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8 2xl:px-12"
    >
      <RouterLink :to="localePath('/')" class="flex items-center gap-2">
        <span class="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_12px_2px_rgba(56,189,248,.7)]" />
        <span class="text-sm font-semibold tracking-[0.2em] text-neutral-100"> PROMPT-AI.ART </span>
      </RouterLink>

      <nav class="flex items-center gap-2 sm:gap-4">
        <RouterLink
          :to="localePath('/')"
          class="hidden rounded-full px-3 py-1.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white sm:block"
        >
          {{ t('nav.gallery') }}
        </RouterLink>

        <button
          type="button"
          class="rounded-full border border-white/10 px-3 py-1.5 text-sm text-neutral-300 transition hover:border-sky-400/50 hover:text-white"
          @click="switchLanguage"
        >
          {{ t('nav.language') }}
        </button>

        <details v-if="auth.user" class="group relative">
          <summary
            class="flex cursor-pointer list-none items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-neutral-200 transition hover:border-sky-400/40"
          >
            <img
              v-if="auth.user.avatarUrl"
              :src="auth.user.avatarUrl"
              alt=""
              class="h-6 w-6 rounded-full object-cover"
            />
            <span
              v-else
              class="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/20 text-xs font-medium text-sky-200"
            >
              {{ displayName.slice(0, 1).toUpperCase() }}
            </span>
            <span class="hidden max-w-[8rem] truncate sm:block">{{ displayName }}</span>
          </summary>

          <div
            class="absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 p-1.5 shadow-2xl backdrop-blur"
          >
            <button
              type="button"
              class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-neutral-300 transition hover:bg-white/5"
              @click="toggleNsfw"
            >
              <span>{{ t('nsfw.label') }}</span>
              <span
                class="rounded-full px-2 py-0.5 text-[11px]"
                :class="
                  auth.user.nsfwPref
                    ? 'bg-rose-500/20 text-rose-200'
                    : 'bg-white/5 text-neutral-500'
                "
              >
                {{ auth.user.nsfwPref ? t('nsfw.enabled') : t('nsfw.disabled') }}
              </span>
            </button>

            <RouterLink
              v-if="auth.isAdmin"
              :to="localePath('/admin')"
              class="block rounded-xl px-3 py-2 text-sm text-neutral-300 transition hover:bg-white/5"
            >
              {{ t('nav.admin') }}
            </RouterLink>

            <button
              type="button"
              class="block w-full rounded-xl px-3 py-2 text-left text-sm text-neutral-300 transition hover:bg-white/5"
              @click="logout"
            >
              {{ t('nav.logout') }}
            </button>
          </div>
        </details>

        <template v-else>
          <RouterLink
            :to="localePath('/login')"
            class="rounded-full px-3 py-1.5 text-sm text-neutral-300 transition hover:text-white"
          >
            {{ t('nav.login') }}
          </RouterLink>
          <RouterLink
            :to="localePath('/register')"
            class="rounded-full bg-sky-500 px-3.5 py-1.5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400"
          >
            {{ t('nav.register') }}
          </RouterLink>
        </template>
      </nav>
    </div>
  </header>
</template>
