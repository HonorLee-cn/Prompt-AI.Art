<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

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
const glow = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const active = ref(false);

let ctx: CanvasRenderingContext2D | null = null;
let frameId = 0;
let lastMove = 0;
let pointerX = 0;
let pointerY = 0;
let dpr = 1;
let columns = 0;
let rows = 0;
let phases: Float32Array | null = null;
let speeds: Float32Array | null = null;
const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const size = computed(() => props.radius * 2);
const glowStyle = computed(() => ({
  width: `${size.value}px`,
  height: `${size.value}px`,
}));
const dotStyle = computed(() => ({
  backgroundSize: `${props.density}px ${props.density}px`,
}));

function draw(now: number): void {
  if (!ctx) return;

  const total = size.value;
  const radius = props.radius;
  const spacing = Math.max(12, props.density);
  const center = radius;

  ctx.clearRect(0, 0, total, total);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();

  let row = 0;
  for (let y = spacing / 2; y < total; y += spacing) {
    let column = 0;
    for (let x = spacing / 2; x < total; x += spacing) {
      const dx = x - center;
      const dy = y - center;
      const distance = Math.hypot(dx, dy);
      if (distance <= radius) {
        const index = row * columns + column;
        const phase = phases?.[index] ?? 0;
        const speed = speeds?.[index] ?? 1;
        const falloff = Math.pow(1 - distance / radius, 2);
        const waveA = Math.sin(
          distance * 0.065 - now * 0.0048 * speed + phase * Math.PI * 2,
        );
        const waveB = Math.sin(
          dx * 0.015 +
            dy * 0.012 +
            distance * 0.032 -
            now * 0.0032 * speed +
            phase * Math.PI * 4,
        );
        const energy = waveA * 0.62 + waveB * 0.38;
        const strength = falloff * (0.64 + 0.36 * energy);

        if (strength > 0.015) {
          const hue = (phase * 360 + now * 0.025 + distance * 0.5 + waveA * 18 + 360) % 360;
          const dotRadius = 0.7 + strength * 2.6;
          ctx.fillStyle = `hsla(${hue}, 92%, 67%, ${Math.min(0.92, 0.08 + strength * 0.82)})`;
          ctx.moveTo(x + dotRadius, y);
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        }
      }
      column += 1;
    }
    row += 1;
  }

  ctx.fill();
  ctx.restore();
}

function updatePosition(): void {
  if (!glow.value) return;
  glow.value.style.transform = `translate3d(${pointerX - props.radius}px, ${pointerY - props.radius}px, 0)`;
}

function frame(now: number): void {
  frameId = 0;
  updatePosition();
  draw(now);
  if (now - lastMove < 380) frameId = window.requestAnimationFrame(frame);
}

function kick(): void {
  if (reducedMotion) {
    updatePosition();
    draw(performance.now());
    return;
  }
  lastMove = performance.now();
  if (frameId === 0) frameId = window.requestAnimationFrame(frame);
}

function stop(): void {
  if (frameId !== 0) {
    window.cancelAnimationFrame(frameId);
    frameId = 0;
  }
  if (ctx) ctx.clearRect(0, 0, size.value, size.value);
}

function onPointerMove(event: PointerEvent): void {
  const element = root.value;
  if (!element) return;

  const rect = element.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const inside = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;

  if (!inside) {
    if (active.value) {
      active.value = false;
      stop();
    }
    return;
  }

  pointerX = x;
  pointerY = y;
  active.value = true;
  kick();
}

function hide(): void {
  active.value = false;
  stop();
}

function onVisibilityChange(): void {
  if (document.visibilityState !== 'visible') hide();
}

function setupCanvas(): void {
  const surface = canvas.value;
  if (!surface) return;

  dpr = Math.min(window.devicePixelRatio || 1, 2);
  surface.width = Math.round(size.value * dpr);
  surface.height = Math.round(size.value * dpr);
  surface.style.width = `${size.value}px`;
  surface.style.height = `${size.value}px`;

  ctx = surface.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  columns = Math.ceil(size.value / Math.max(12, props.density)) + 1;
  rows = columns;
  phases = new Float32Array(columns * rows);
  speeds = new Float32Array(columns * rows);
  for (let index = 0; index < phases.length; index += 1) {
    phases[index] = Math.random();
    speeds[index] = 0.8 + Math.random() * 0.6;
  }
}

onMounted(() => {
  setupCanvas();
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('blur', hide);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('blur', hide);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  stop();
});
</script>

<template>
  <div
    ref="root"
    class="tech-dot-field pointer-events-none relative h-full w-full overflow-hidden"
  >
    <div class="tech-dot-base absolute inset-0" :style="dotStyle" aria-hidden="true" />

    <div
      ref="glow"
      class="tech-dot-glow"
      :class="{ 'is-active': active }"
      :style="glowStyle"
      aria-hidden="true"
    >
      <canvas ref="canvas" />
    </div>
  </div>
</template>

<style scoped>
.tech-dot-base {
  background-image: radial-gradient(
    circle,
    rgba(148, 163, 184, 0.22) 1px,
    transparent 1.25px
  );
  background-position: center center;
  opacity: 0.72;
}

.tech-dot-glow {
  position: absolute;
  top: 0;
  left: 0;
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
  transform: translate3d(-1000px, -1000px, 0);
  transition: opacity 160ms ease-out;
}

.tech-dot-glow.is-active {
  opacity: 1;
}

.tech-dot-glow canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
