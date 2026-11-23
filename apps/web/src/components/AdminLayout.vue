<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminPath } from '../lib/adminPath';
import { localePath } from '../router';
import { useAdminStore } from '../stores/admin';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const admin = useAdminStore();
const route = useRoute();
const router = useRouter();
const ready = ref(false);
const denied = ref(false);
let timer: number | undefined;

const links = [
  { path: adminPath(), label: '待审核' },
  { path: adminPath('/content'), label: '内容' },
  { path: adminPath('/tags'), label: '标签' },
  { path: adminPath('/users'), label: '用户' },
  { path: adminPath('/share-links'), label: '分享链接' },
  { path: adminPath('/media'), label: '资源迁移' },
  { path: adminPath('/ai'), label: '模型配置' },
  { path: adminPath('/settings'), label: '设置' },
  { path: adminPath('/translation'), label: '翻译配置' },
  { path: adminPath('/prompts/reverse'), label: '反推提示词' },
  { path: adminPath('/prompts/translation'), label: '翻译提示词' },
];

function isActive(path: string): boolean {
  const current = route.path.replace(/^\/en(?=\/|$)/, '') || '/';
  if (path === adminPath()) return current === path;
  return current === path || current.startsWith(`${path}/`);
}

onMounted(async () => {
  await auth.init();
  if (!auth.user) {
    await router.replace({ path: localePath('/login'), query: { redirect: route.fullPath } });
    return;
  }
  if (auth.user.role !== 'admin') {
    denied.value = true;
    return;
  }

  await admin.refresh();
  ready.value = true;
  timer = window.setInterval(() => void admin.refresh(), 30_000);
});

onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <section class="mx-auto w-full px-4 py-8 sm:px-6 lg:px-8 2xl:px-12">
    <div v-if="denied" class="rounded-2xl border border-rose-400/20 bg-rose-500/5 p-10 text-center">
      <h1 class="text-xl text-rose-200">无权访问</h1>
      <p class="mt-2 text-sm text-neutral-500">该页面仅管理员可用。</p>
    </div>

    <div
      v-else-if="!ready"
      class="h-64 animate-pulse rounded-2xl border border-white/5 bg-white/[0.03]"
    />

    <template v-else>
      <header class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="text-xs uppercase tracking-[0.3em] text-sky-300/80">ADMIN</p>
          <h1 class="mt-2 text-2xl font-semibold text-neutral-100">Prompt-AI.ART 管理后台</h1>
        </div>
        <div class="flex items-center gap-2 text-xs text-neutral-500">
          <span>待审核</span>
          <span class="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-200">
            {{ admin.stats.pending }}
          </span>
          <span class="ml-3">举报</span>
          <span class="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-200">
            {{ admin.stats.openReports }}
          </span>
        </div>
      </header>

      <nav
        class="mt-5 flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02] p-1.5"
      >
        <RouterLink
          v-for="link in links"
          :key="link.path"
          :to="localePath(link.path)"
          class="shrink-0 rounded-xl px-4 py-2 text-sm transition"
          :class="
            isActive(link.path)
              ? 'bg-sky-500/15 text-sky-200'
              : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-200'
          "
        >
          {{ link.label }}
          <span
            v-if="link.path === adminPath() && admin.stats.pending > 0"
            class="ml-1 rounded-full bg-amber-500/20 px-1.5 text-[10px] text-amber-200"
          >
            {{ admin.stats.pending }}
          </span>
        </RouterLink>
      </nav>

      <div class="mt-6">
        <slot />
      </div>
    </template>
  </section>
</template>
