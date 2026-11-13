<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    density?: number;
  }>(),
  {
    density: 18,
  },
);

const dotStyle = computed(() => ({
  backgroundSize: `${props.density}px ${props.density}px`,
}));
</script>

<template>
  <div
    class="tech-dot-field pointer-events-none relative h-full w-full overflow-hidden"
    :style="{ '--dot-gap': `${density}px` }"
  >
    <div class="tech-dot-base absolute inset-0" :style="dotStyle" aria-hidden="true" />

    <div class="tech-dot-wave absolute inset-0" aria-hidden="true">
      <div class="tech-wave tech-wave-a" />
      <div class="tech-wave tech-wave-b" />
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

.tech-dot-wave {
  overflow: hidden;
  opacity: 0.82;
  mix-blend-mode: screen;
  -webkit-mask-image: radial-gradient(circle, #000 1px, transparent 1.35px);
  mask-image: radial-gradient(circle, #000 1px, transparent 1.35px);
  -webkit-mask-size: var(--dot-gap) var(--dot-gap);
  mask-size: var(--dot-gap) var(--dot-gap);
  -webkit-mask-position: center;
  mask-position: center;
}

.tech-wave {
  position: absolute;
  top: -30%;
  left: -30%;
  width: 160%;
  height: 160%;
  will-change: transform;
  opacity: 0.9;
}

.tech-wave-a {
  background:
    radial-gradient(circle at 24% 38%, rgba(34, 211, 238, 0.95), transparent 26%),
    radial-gradient(circle at 62% 52%, rgba(167, 139, 250, 0.9), transparent 28%),
    radial-gradient(circle at 42% 28%, rgba(244, 114, 182, 0.55), transparent 22%),
    radial-gradient(circle at 78% 72%, rgba(56, 189, 248, 0.5), transparent 25%);
  animation: tech-wave-a 19s ease-in-out infinite alternate;
}

.tech-wave-b {
  background:
    radial-gradient(circle at 72% 32%, rgba(34, 211, 238, 0.7), transparent 24%),
    radial-gradient(circle at 28% 68%, rgba(217, 70, 239, 0.72), transparent 26%),
    radial-gradient(circle at 55% 82%, rgba(129, 140, 248, 0.6), transparent 22%);
  animation: tech-wave-b 27s ease-in-out -7s infinite alternate-reverse;
}

@keyframes tech-wave-a {
  0% {
    transform: translate3d(-8%, -5%, 0) rotate(-4deg) scale(1);
  }
  50% {
    transform: translate3d(7%, 4%, 0) rotate(10deg) scale(1.08);
  }
  100% {
    transform: translate3d(-2%, 8%, 0) rotate(-7deg) scale(1.03);
  }
}

@keyframes tech-wave-b {
  0% {
    transform: translate3d(6%, -6%, 0) rotate(6deg) scale(1.04);
  }
  55% {
    transform: translate3d(-7%, 5%, 0) rotate(-9deg) scale(1);
  }
  100% {
    transform: translate3d(3%, 9%, 0) rotate(5deg) scale(1.08);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tech-wave-a,
  .tech-wave-b {
    animation: none;
  }
}
</style>
