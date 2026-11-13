<script setup lang="ts">
import { useToastStore } from '../stores/toast';

const toast = useToastStore();
</script>

<template>
  <div
    class="pointer-events-none fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 flex-col gap-2"
  >
    <div
      v-for="message in toast.messages"
      :key="message.id"
      class="rounded-full border px-4 py-2 text-sm shadow-xl backdrop-blur"
      :class="
        message.tone === 'error'
          ? 'border-rose-400/30 bg-rose-500/15 text-rose-200'
          : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-100'
      "
    >
      {{ message.text }}
    </div>
  </div>
</template>
