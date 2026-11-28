<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { adminPath } from '../lib/adminPath';
import { localePath, switchLocalePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import GitHubIcon from './GitHubIcon.vue';

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();
const githubUrl = 'https://github.com/HonorLee-cn/Prompt-AI.Art';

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
    <div
      class="relative z-10 mx-auto flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8 2xl:px-12"
    >
      <RouterLink :to="localePath('/')" class="flex items-center gap-2">
        <span class="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_12px_2px_rgba(56,189,248,.7)]" />
        <span class="text-sm font-semibold tracking-[0.2em] text-neutral-100"> PROMPT-AI.ART </span>
      </RouterLink>

      <nav class="flex items-center gap-2 sm:gap-4">
        <RouterLink
          :to="localePath('/gallery')"
          class="hidden rounded-full px-3 py-1.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white sm:block"
        >
          {{ t('nav.gallery') }}
        </RouterLink>

        <RouterLink
          :to="localePath('/share')"
          class="hidden rounded-full px-3 py-1.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white sm:block"
        >
          {{ t('nav.share') }}
        </RouterLink>

        <RouterLink
          :to="localePath('/chrome-extension')"
          class="hidden rounded-full px-3 py-1.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white md:block"
        >
          {{ t('nav.chrome') }}
        </RouterLink>

        <RouterLink
          :to="localePath('/comfyui')"
          class="hidden rounded-full px-3 py-1.5 text-sm text-neutral-400 transition hover:bg-white/5 hover:text-white md:block"
        >
          {{ t('nav.comfyui') }}
        </RouterLink>

        <a
          :href="githubUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:border-sky-400/50 hover:bg-sky-400/10 hover:text-sky-300"
          aria-label="GitHub"
          title="GitHub"
        >
          <GitHubIcon class="h-4 w-4" />
        </a>

        <button
          type="button"
          class="flex h-9 items-center gap-1 rounded-full border border-white/10 px-1.5 text-[11px] text-neutral-300 transition hover:border-sky-400/50"
          :aria-label="t('nav.language')"
          :title="t('nav.language')"
          @click="switchLanguage"
        >
          <span
            class="grid h-6 w-6 place-items-center rounded-full transition"
            :class="!isEnglish ? 'bg-sky-500/20 text-sky-200' : 'text-neutral-500'"
          >
            中
          </span>
          <span class="h-3 w-px bg-white/10" />
          <span
            class="grid h-6 w-6 place-items-center rounded-full transition"
            :class="isEnglish ? 'bg-sky-500/20 text-sky-200' : 'text-neutral-500'"
          >
            EN
          </span>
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
            <RouterLink
              :to="localePath('/me/prompts')"
              class="block rounded-xl px-3 py-2 text-sm text-neutral-300 transition hover:bg-white/5"
            >
              {{ t('nav.account') }}
            </RouterLink>

            <button
              type="button"
              role="switch"
              :aria-checked="auth.user.nsfwPref"
              class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-neutral-300 transition hover:bg-white/5"
              @click="toggleNsfw"
            >
              <span>{{ t('nsfw.label') }}</span>
              <span
                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition"
                :class="auth.user.nsfwPref ? 'bg-rose-500/80' : 'bg-neutral-700'"
              >
                <span
                  class="absolute h-4 w-4 rounded-full bg-white shadow transition-transform"
                  :class="auth.user.nsfwPref ? 'translate-x-4' : 'translate-x-0.5'"
                />
              </span>
            </button>

            <RouterLink
              v-if="auth.isAdmin"
              :to="localePath(adminPath())"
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
