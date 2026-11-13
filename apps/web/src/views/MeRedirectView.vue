<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { localePath } from '../router';

const router = useRouter();

onMounted(() => {
  void router.replace(localePath('/me/prompts'));
});
</script>

<template>
  <div class="mx-auto w-full px-4 py-16 text-sm text-neutral-500 sm:px-6 lg:px-8 2xl:px-12">…</div>
</template>
