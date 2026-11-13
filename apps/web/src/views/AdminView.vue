<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6">
    <p class="text-xs uppercase tracking-[0.3em] text-neutral-500">Admin</p>
    <h1 class="mt-4 text-3xl font-semibold text-neutral-100">{{ t('app.name') }} · Admin</h1>
    <p class="mt-3 text-sm text-neutral-400">
      管理后台将在 S7 实现（待审核 / 内容 / 标签 / 用户 / 设置，仅中文）。
    </p>
    <RouterLink to="/" class="mt-8 text-sm text-sky-300 hover:text-sky-200">
      ← {{ t('app.name') }}
    </RouterLink>
  </div>
</template>
