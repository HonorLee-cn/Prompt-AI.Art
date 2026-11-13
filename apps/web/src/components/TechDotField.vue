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
const active = ref(false);

let frameId = 0;
let pointerX = 0;
let pointerY = 0;

const glowStyle = computed(() => ({
  width: `${props.radius * 2}px`,
  height: `${props.radius * 2}px`,
}));

const dotStyle = computed(() => ({
  backgroundSize: `${props.density}px ${props.density}px`,
}));

function updatePosition(): void {
  frameId = 0;
  if (!glow.value) return;
  glow.value.style.transform = `translate3d(${pointerX - props.radius}px, ${pointerY - props.radius}px, 0)`;
}

function schedulePosition(): void {
  if (frameId !== 0) return;
  frameId = window.requestAnimationFrame(updatePosition);
}

function onPointerMove(event: PointerEvent): void {
  const element = root.value;
  if (!element) return;

  const rect = element.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const inside = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;

  if (!inside) {
    active.value = false;
    return;
  }

  pointerX = x;
  pointerY = y;
  active.value = true;
  schedulePosition();
}

function hide(): void {
  active.value = false;
}

function onVisibilityChange(): void {
  if (document.visibilityState !== 'visible') hide();
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('blur', hide);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('blur', hide);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (frameId !== 0) window.cancelAnimationFrame(frameId);
});
</script>

<template>
  <div
    ref="root"
    class="tech-dot-field pointer-events-none relative h-full w-full overflow-hidden"
    :style="{ '--dot-gap': `${density}px` }"
  >
    <div class="tech-dot-base absolute inset-0" :style="dotStyle" aria-hidden="true" />

    <div
      ref="glow"
      class="tech-dot-glow"
      :class="{ 'is-active': active }"
      :style="glowStyle"
      aria-hidden="true"
    >
      <div class="tech-dot-glow-core" />
      <div class="tech-dot-glow-ring" />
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
  transition: opacity 180ms ease-out;
}

.tech-dot-glow.is-active {
  opacity: 1;
}

.tech-dot-glow:not(.is-active) .tech-dot-glow-core,
.tech-dot-glow:not(.is-active) .tech-dot-glow-ring {
  animation-play-state: paused;
}

.tech-dot-glow-core {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background:
    radial-gradient(circle at 28% 38%, rgba(34, 211, 238, 0.75), transparent 44%),
    radial-gradient(circle at 70% 64%, rgba(167, 139, 250, 0.68), transparent 46%),
    radial-gradient(circle at 48% 28%, rgba(244, 114, 182, 0.5), transparent 38%);
  -webkit-mask-image: radial-gradient(circle, #000 1px, transparent 1.35px);
  mask-image: radial-gradient(circle, #000 1px, transparent 1.35px);
  -webkit-mask-size: var(--dot-gap) var(--dot-gap);
  mask-size: var(--dot-gap) var(--dot-gap);
  -webkit-mask-position: center;
  mask-position: center;
  mix-blend-mode: screen;
  animation: dot-wave 3.4s ease-in-out infinite alternate;
}

.tech-dot-glow-ring {
  position: absolute;
  inset: 14%;
  border-radius: 50%;
  border: 1px solid rgba(125, 211, 252, 0.32);
  box-shadow:
    0 0 20px rgba(56, 189, 248, 0.24),
    inset 0 0 16px rgba(167, 139, 250, 0.16);
  opacity: 0.55;
  animation: dot-ring 2.8s ease-out infinite;
}

@keyframes dot-wave {
  from {
    transform: translate3d(-3px, 2px, 0) scale(0.98);
    opacity: 0.72;
  }
  to {
    transform: translate3d(3px, -2px, 0) scale(1.02);
    opacity: 1;
  }
}

@keyframes dot-ring {
  0% {
    transform: scale(0.86);
    opacity: 0.5;
  }
  70% {
    transform: scale(1.04);
    opacity: 0.18;
  }
  100% {
    transform: scale(1.08);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tech-dot-glow-core,
  .tech-dot-glow-ring {
    animation: none;
  }

  .tech-dot-glow-ring {
    opacity: 0.3;
  }
}
</style>
