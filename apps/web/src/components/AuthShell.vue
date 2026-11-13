<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();
</script>

<template>
  <section class="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-6 py-14">
    <div class="rounded-3xl border border-white/10 bg-white/[0.03] p-7 shadow-2xl backdrop-blur">
      <h1 class="text-2xl font-semibold text-neutral-100">{{ title }}</h1>
      <p v-if="subtitle" class="mt-2 text-sm leading-6 text-neutral-500">{{ subtitle }}</p>
      <div class="mt-6">
        <slot />
      </div>
    </div>
    <div class="mt-5 text-center text-sm text-neutral-500">
      <slot name="footer" />
    </div>
  </section>
</template>
