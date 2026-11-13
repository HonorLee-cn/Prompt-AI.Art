<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import SiteFooter from './components/SiteFooter.vue';
import SiteHeader from './components/SiteHeader.vue';
import ToastHost from './components/ToastHost.vue';
import { useAuthStore } from './stores/auth';

const auth = useAuthStore();
const route = useRoute();
const bare = computed(() => route.name === 'landing' || route.name === 'en-landing');

onMounted(() => {
  void auth.init();
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <SiteHeader v-if="!bare" />
    <main class="relative z-10 flex-1">
      <RouterView />
    </main>
    <SiteFooter v-if="!bare" class="relative z-10" />
    <ToastHost />
  </div>
</template>
