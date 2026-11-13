<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import SiteFooter from './components/SiteFooter.vue';
import SiteHeader from './components/SiteHeader.vue';
import ToastHost from './components/ToastHost.vue';
import { useAuthStore } from './stores/auth';

const auth = useAuthStore();

onMounted(() => {
  void auth.init();
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <SiteHeader />
    <main class="relative z-10 flex-1">
      <RouterView />
    </main>
    <SiteFooter class="relative z-10" />
    <ToastHost />
  </div>
</template>
