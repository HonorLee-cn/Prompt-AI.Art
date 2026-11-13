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
  opacity: 0.85;
  background: linear-gradient(
    115deg,
    #06b6d4,
    #7c3aed 45%,
    #db2777 74%,
    #0284c7 100%
  );
  -webkit-mask-image: radial-gradient(circle, #000 1.6px, transparent 2.2px);
  mask-image: radial-gradient(circle, #000 1.6px, transparent 2.2px);
  -webkit-mask-size: var(--dot-gap) var(--dot-gap);
  mask-size: var(--dot-gap) var(--dot-gap);
  -webkit-mask-position: center;
  mask-position: center;
}

.tech-wave {
  position: absolute;
  top: -40%;
  left: -40%;
  width: 180%;
  height: 180%;
  will-change: transform;
  opacity: 0.95;
}

.tech-wave-a {
  background: linear-gradient(
    105deg,
    transparent 16%,
    #22d3ee 34%,
    #a78bfa 48%,
    #f472b6 62%,
    transparent 82%
  );
  animation: tech-wave-a 7s linear infinite;
}

.tech-wave-b {
  background: linear-gradient(
    75deg,
    transparent 22%,
    #38bdf8 40%,
    #d946ef 54%,
    #818cf8 66%,
    transparent 80%
  );
  opacity: 0.55;
  animation: tech-wave-b 11s linear infinite;
}

@keyframes tech-wave-a {
  from {
    transform: translate3d(-34%, -8%, 0) rotate(8deg);
  }
  to {
    transform: translate3d(34%, 8%, 0) rotate(8deg);
  }
}

@keyframes tech-wave-b {
  from {
    transform: translate3d(30%, 7%, 0) rotate(-10deg);
  }
  to {
    transform: translate3d(-30%, -7%, 0) rotate(-10deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tech-wave-a {
    animation-duration: 12s;
  }

  .tech-wave-b {
    animation-duration: 18s;
  }
}
</style>
