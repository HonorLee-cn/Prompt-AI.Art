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
      <TechDotField :density="18" :radius="130" />
    </div>

    <div class="site-head-fx" aria-hidden="true">
      <div class="site-head-grid" />
      <div class="site-head-orb site-head-orb-left" />
      <div class="site-head-orb site-head-orb-right" />
      <div class="site-head-scan" />
      <div class="site-head-line" />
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

<style scoped>
.site-head-fx {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 72px;
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
  -webkit-mask-image: linear-gradient(to top, black 0%, black 35%, transparent 100%);
  mask-image: linear-gradient(to top, black 0%, black 35%, transparent 100%);
}

.site-head-grid {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 18px;
  opacity: 0.22;
  background-image:
    linear-gradient(to right, rgba(56, 189, 248, 0.28) 1px, transparent 1px),
    linear-gradient(to top, rgba(129, 140, 248, 0.2) 1px, transparent 1px);
  background-size: 32px 100%, 100% 9px;
  animation: head-grid-drift 14s linear infinite;
}

.site-head-orb {
  position: absolute;
  bottom: -34px;
  width: 220px;
  height: 64px;
  border-radius: 999px;
  filter: blur(24px);
  opacity: 0.42;
  will-change: transform, opacity;
}

.site-head-orb-left {
  left: 8%;
  background: radial-gradient(ellipse, rgba(56, 189, 248, 0.5), transparent 70%);
  animation: head-orb-drift 9s ease-in-out infinite;
}

.site-head-orb-right {
  right: 6%;
  background: radial-gradient(ellipse, rgba(167, 139, 250, 0.42), transparent 70%);
  animation: head-orb-drift 11s ease-in-out -4s infinite reverse;
}

.site-head-scan {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 34%;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(103, 232, 249, 0.15) 22%,
    rgba(186, 230, 253, 0.95) 50%,
    rgba(167, 139, 250, 0.45) 78%,
    transparent
  );
  filter: drop-shadow(0 0 5px rgba(56, 189, 248, 0.65));
  animation: head-scan 7.5s cubic-bezier(0.45, 0, 0.55, 1) infinite;
  will-change: transform, opacity;
}

.site-head-line {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 1px;
  opacity: 0.65;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(56, 189, 248, 0.15) 18%,
    rgba(125, 211, 252, 0.75) 42%,
    rgba(167, 139, 250, 0.55) 58%,
    rgba(56, 189, 248, 0.12) 82%,
    transparent 100%
  );
  background-size: 220% 100%;
  animation: head-line-flow 9s linear infinite;
}

@keyframes head-grid-drift {
  from {
    background-position: 0 0, 0 0;
  }
  to {
    background-position: 32px 0, 0 0;
  }
}

@keyframes head-orb-drift {
  0%,
  100% {
    transform: translate3d(0, 0, 0) scale(1);
    opacity: 0.3;
  }
  50% {
    transform: translate3d(24px, -3px, 0) scale(1.12);
    opacity: 0.55;
  }
}

@keyframes head-scan {
  0% {
    transform: translateX(-120%);
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  82% {
    opacity: 1;
  }
  100% {
    transform: translateX(420%);
    opacity: 0;
  }
}

@keyframes head-line-flow {
  from {
    background-position: 0% 0;
  }
  to {
    background-position: 220% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .site-head-grid,
  .site-head-orb,
  .site-head-scan,
  .site-head-line {
    animation: none;
  }

  .site-head-scan {
    opacity: 0;
  }
}
</style>
