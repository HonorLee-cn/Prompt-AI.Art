<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import SiteFooter from './components/SiteFooter.vue';
import SiteHeader from './components/SiteHeader.vue';
import TechDotField from './components/TechDotField.vue';
import ToastHost from './components/ToastHost.vue';
import { useAuthStore } from './stores/auth';

const auth = useAuthStore();

onMounted(() => {
  void auth.init();
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <div class="pointer-events-none fixed inset-0 z-0">
      <TechDotField />
    </div>
    <div
      class="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-b from-white/[0.025] via-transparent to-white/[0.015] backdrop-blur-[4px] backdrop-saturate-150"
      aria-hidden="true"
    />
    <SiteHeader />
    <main class="relative z-10 flex-1">
      <RouterView />
    </main>
    <SiteFooter class="relative z-10" />
    <ToastHost />
  </div>
</template>
