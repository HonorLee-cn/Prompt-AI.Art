<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    density?: number;
    radius?: number;
  }>(),
  {
    density: 18,
    radius: 180,
  },
);

const root = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);

let ctx: CanvasRenderingContext2D | null = null;
let width = 0;
let height = 0;
let dpr = 1;
let frameId = 0;
let reducedMotion = false;
let resizeObserver: ResizeObserver | null = null;
const pointer = { x: 0, y: 0, active: false };

function resize(): void {
  const element = root.value;
  const surface = canvas.value;
  if (!element || !surface) return;

  const rect = element.getBoundingClientRect();
  width = Math.max(1, Math.round(rect.width));
  height = Math.max(1, Math.round(rect.height));
  dpr = Math.min(window.devicePixelRatio || 1, 2);

  surface.width = Math.round(width * dpr);
  surface.height = Math.round(height * dpr);
  surface.style.width = `${width}px`;
  surface.style.height = `${height}px`;

  ctx = surface.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (pointer.active && reducedMotion) draw(performance.now());
}

function clear(): void {
  if (ctx) ctx.clearRect(0, 0, width, height);
}

function draw(now: number): void {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  if (!pointer.active) return;

  const spacing = Math.max(12, props.density);
  const radius = Math.max(40, props.radius);
  const startX = Math.max(0, Math.floor((pointer.x - radius) / spacing) * spacing);
  const endX = Math.min(width, pointer.x + radius + spacing);
  const startY = Math.max(0, Math.floor((pointer.y - radius) / spacing) * spacing);
  const endY = Math.min(height, pointer.y + radius + spacing);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let y = startY; y <= endY; y += spacing) {
    for (let x = startX; x <= endX; x += spacing) {
      const dx = x - pointer.x;
      const dy = y - pointer.y;
      const distance = Math.hypot(dx, dy);
      if (distance > radius) continue;

      const falloff = Math.pow(1 - distance / radius, 2);
      const wave = Math.sin(distance * 0.075 - now * 0.0055);
      const strength = falloff * (0.64 + 0.36 * wave);
      if (strength <= 0.015) continue;

      const angle = Math.atan2(dy, dx);
      const hue = (angle * 180) / Math.PI + now * 0.035 + distance * 0.55 + 205;
      const dotRadius = 0.7 + strength * 2.4;

      ctx.beginPath();
      ctx.fillStyle = `hsla(${hue}, 92%, 67%, ${Math.min(0.92, 0.1 + strength * 0.8)})`;
      ctx.shadowBlur = strength * 9;
      ctx.shadowColor = `hsla(${hue}, 95%, 64%, 0.75)`;
      ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function loop(now: number): void {
  draw(now);
  frameId = window.requestAnimationFrame(loop);
}

function start(): void {
  if (reducedMotion) {
    draw(performance.now());
    return;
  }
  if (frameId !== 0) return;
  frameId = window.requestAnimationFrame(loop);
}

function stop(): void {
  if (frameId !== 0) {
    window.cancelAnimationFrame(frameId);
    frameId = 0;
  }
  clear();
}

function onPointerMove(event: PointerEvent): void {
  const element = root.value;
  if (!element) return;

  const rect = element.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const inside = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;

  if (!inside) {
    if (pointer.active) {
      pointer.active = false;
      stop();
    }
    return;
  }

  pointer.x = x;
  pointer.y = y;
  pointer.active = true;
  start();
}

function onBlur(): void {
  pointer.active = false;
  stop();
}

function onVisibilityChange(): void {
  if (document.visibilityState !== 'visible') {
    pointer.active = false;
    stop();
  }
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  resize();
  resizeObserver = new ResizeObserver(resize);
  if (root.value) resizeObserver.observe(root.value);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('blur', onBlur);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  stop();
});
</script>

<template>
  <div ref="root" class="tech-dot-field pointer-events-none relative h-full w-full overflow-hidden">
    <div
      class="tech-dot-base absolute inset-0"
      :style="{ backgroundSize: `${density}px ${density}px` }"
      aria-hidden="true"
    />
    <canvas ref="canvas" class="pointer-events-none absolute inset-0" aria-hidden="true" />
  </div>
</template>

<style scoped>
.tech-dot-base {
  background-image: radial-gradient(
    circle,
    rgba(148, 163, 184, 0.2) 1px,
    transparent 1.25px
  );
  background-position: center center;
  opacity: 0.75;
}
</style>
