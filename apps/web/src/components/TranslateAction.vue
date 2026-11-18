<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    disabled?: boolean;
    loading?: boolean;
  }>(),
  {
    disabled: false,
    loading: false,
  },
);
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1 rounded-full border border-sky-400/20 bg-sky-400/10 px-2 py-0.5 text-[11px] leading-4 text-sky-200 transition hover:border-sky-300/40 hover:bg-sky-400/15 hover:text-sky-100 disabled:cursor-not-allowed disabled:opacity-40"
    :disabled="disabled || loading"
  >
    <svg viewBox="0 0 16 16" fill="none" class="h-3 w-3 shrink-0" aria-hidden="true">
      <path
        d="M1.5 3.5h6M4.5 2v1.5c0 2.4-1.3 4.2-3 5.2M3 6.2c.9 1.5 2.3 2.6 4 3.3M8.5 13.5l2.7-6.5 2.8 6.5M9.6 11.6h3.4"
        stroke="currentColor"
        stroke-width="1.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <span>{{ label }}</span>
  </button>
</template>
