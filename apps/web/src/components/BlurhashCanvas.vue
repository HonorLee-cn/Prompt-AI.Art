<script setup lang="ts">
import { decode } from 'blurhash';
import { onMounted, ref, watch } from 'vue';

const props = defineProps<{ hash?: string | null }>();
const canvas = ref<HTMLCanvasElement | null>(null);

function draw(): void {
  const element = canvas.value;
  if (!element || !props.hash) return;

  try {
    const pixels = decode(props.hash, 32, 32);
    const context = element.getContext('2d');
    if (!context) return;

    const image = context.createImageData(32, 32);
    image.data.set(pixels);
    context.putImageData(image, 0, 0);
  } catch {
    // Ignore malformed hashes; the underlying image still loads.
  }
}

onMounted(draw);
watch(() => props.hash, draw);
</script>

<template>
  <canvas ref="canvas" width="32" height="32" class="h-full w-full" aria-hidden="true" />
</template>
