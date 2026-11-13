<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { localePath } from '../router';
import { useAuthStore } from '../stores/auth';

const { t } = useI18n();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const ready = ref(false);

const links = computed(() => [
  { path: '/me/prompts', label: t('me.prompts') },
  { path: '/me/reverse', label: t('me.reverse') },
  { path: '/me/favorites', label: t('me.favorites') },
  { path: '/me/settings', label: t('me.settings') },
  { path: '/me/api-keys', label: t('me.apiKeys') },
]);

function isActive(path: string): boolean {
  return route.path === localePath(path) || route.path.startsWith(`${localePath(path)}/`);
}

onMounted(async () => {
  await auth.init();
  if (!auth.user) {
    await router.replace({
      path: localePath('/login'),
      query: { redirect: route.fullPath },
    });
    return;
  }
  ready.value = true;
});
</script>

<template>
  <section class="mx-auto w-full px-4 py-8 sm:px-6 lg:px-8 2xl:px-12">
    <div class="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside class="space-y-4">
        <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div class="flex items-center gap-3">
            <img
              v-if="auth.user?.avatarUrl"
              :src="auth.user.avatarUrl"
              alt=""
              class="h-10 w-10 rounded-full object-cover"
            />
            <div
              v-else
              class="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/20 text-sm text-sky-200"
            >
              {{ (auth.user?.nickname || auth.user?.username || '?').slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0">
              <p class="truncate text-sm text-neutral-200">
                {{ auth.user?.nickname || auth.user?.username }}
              </p>
              <p class="truncate text-xs text-neutral-500">{{ auth.user?.email }}</p>
            </div>
          </div>
        </div>

        <nav
          class="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02] p-1.5 lg:flex-col"
        >
          <RouterLink
            v-for="link in links"
            :key="link.path"
            :to="localePath(link.path)"
            class="shrink-0 rounded-xl px-3 py-2 text-sm transition"
            :class="
              isActive(link.path)
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-200'
            "
          >
            {{ link.label }}
          </RouterLink>
        </nav>

        <RouterLink
          :to="localePath('/me/prompts/new')"
          class="block rounded-2xl bg-sky-500 px-4 py-2.5 text-center text-sm font-medium text-neutral-950 transition hover:bg-sky-400"
        >
          {{ t('me.newPrompt') }}
        </RouterLink>
      </aside>

      <div v-if="ready" class="min-w-0">
        <slot />
      </div>
      <div v-else class="h-64 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]" />
    </div>
  </section>
</template>
