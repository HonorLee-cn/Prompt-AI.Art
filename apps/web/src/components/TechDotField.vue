<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    density?: number;
  }>(),
  {
    density: 12,
  },
);

const root = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);

let ctx: CanvasRenderingContext2D | null = null;
let raf = 0;
let width = 0;
let height = 0;
let dpr = 1;
let time = 0;
let lastFrame = 0;
let dotImgs: HTMLCanvasElement[] = [];
let resizeObserver: ResizeObserver | null = null;
let intersectionObserver: IntersectionObserver | null = null;
let running = false;
let visible = true;

const SPACING = 12;
const DOT_RADIUS = 3;
const HUE_VARIANTS = 24;
const HUE_MIN = 215;
const HUE_MAX = 278;
const COLOR_SHIFT_SPEED = 0.01;
const BASE_AMPLITUDE = 14;
const BASE_SPEED = 0.016;
const DRIVER_COUNT = 5;
const TARGET_FPS = 24;

const drivers: Array<{
  x: number;
  y: number;
  vx: number;
  vy: number;
  amp: number;
  freq: number;
  phase: number;
}> = [];

function makeDotSprites(): void {
  dotImgs = [];
  const size = Math.ceil(DOT_RADIUS * 2 * dpr) + 4;

  for (let index = 0; index < HUE_VARIANTS; index += 1) {
    const t = index / (HUE_VARIANTS - 1);
    const hue = HUE_MIN + t * (HUE_MAX - HUE_MIN);
    const sprite = document.createElement('canvas');
    sprite.width = size;
    sprite.height = size;
    const octx = sprite.getContext('2d');
    if (!octx) continue;

    const gradient = octx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      DOT_RADIUS * dpr,
    );
    gradient.addColorStop(0, `hsla(${hue}, 68%, 86%, 1)`);
    gradient.addColorStop(0.45, `hsla(${hue + 4}, 78%, 58%, 0.76)`);
    gradient.addColorStop(1, `hsla(${hue + 10}, 82%, 38%, 0)`);
    octx.fillStyle = gradient;
    octx.beginPath();
    octx.arc(size / 2, size / 2, DOT_RADIUS * dpr, 0, Math.PI * 2);
    octx.fill();
    dotImgs.push(sprite);
  }
}

function resize(): void {
  const surface = canvas.value;
  if (!surface) return;

  const rect = root.value?.getBoundingClientRect();
  width = Math.max(1, Math.round(rect?.width ?? 0));
  height = Math.max(1, Math.round(rect?.height ?? 0));
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  surface.width = Math.floor(width * dpr);
  surface.height = Math.floor(height * dpr);
  surface.style.width = `${width}px`;
  surface.style.height = `${height}px`;

  ctx = surface.getContext('2d', { alpha: true });
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  makeDotSprites();
}

function initDrivers(): void {
  drivers.length = 0;
  for (let index = 0; index < DRIVER_COUNT; index += 1) {
    drivers.push({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.0008,
      vy: (Math.random() - 0.5) * 0.0008,
      amp: 0.4 + Math.random() * 0.8,
      freq: 0.3 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
    });
  }
}

function updateDrivers(step: number): void {
  for (const driver of drivers) {
    driver.x += driver.vx * step;
    driver.y += driver.vy * step;
    driver.phase += 0.005 * step;

    if (driver.x < 0 || driver.x > 1) driver.vx *= -1;
    if (driver.y < 0 || driver.y > 1) driver.vy *= -1;
    driver.x = Math.max(0, Math.min(1, driver.x));
    driver.y = Math.max(0, Math.min(1, driver.y));
  }
}

function pointOffset(nx: number, ny: number): number {
  let offset = 0;
  offset += Math.sin(nx * 1.2 + time * BASE_SPEED) * BASE_AMPLITUDE;
  offset += Math.cos(ny * 0.9 + time * BASE_SPEED * 0.7) * BASE_AMPLITUDE * 0.8;
  offset +=
    Math.sin((nx + ny) * 0.7 + time * BASE_SPEED * 1.15) * BASE_AMPLITUDE * 0.6;
  offset +=
    Math.sin(nx * 2.1 - ny * 1.3 + time * BASE_SPEED * 0.85) * BASE_AMPLITUDE * 0.45;

  for (const driver of drivers) {
    const dx = nx - driver.x;
    const dy = ny - driver.y;
    const falloff = Math.exp(-(dx * dx + dy * dy) * 4.5);
    offset +=
      Math.sin(time * BASE_SPEED * 2.2 * driver.freq + driver.phase) *
      driver.amp *
      falloff *
      BASE_AMPLITUDE;
  }

  return offset;
}

function hueIndex(nx: number, ny: number, column: number, row: number): number {
  const t = time * COLOR_SHIFT_SPEED;
  const n1 = Math.sin(nx * 7.3 + ny * 5.1 + t) * 0.5 + 0.5;
  const n2 = Math.sin(t * 1.37 + column * 0.19 + row * 0.27) * 0.5 + 0.5;
  const n3 = Math.sin((nx + ny) * 11.2 + t * 0.85 + column * 0.07) * 0.5 + 0.5;
  const n4 = Math.sin(nx * 22.1 - ny * 17.4 + t * 0.55) * 0.5 + 0.5;
  const mix = n1 * 0.32 + n2 * 0.28 + n3 * 0.22 + n4 * 0.18;
  return Math.min(HUE_VARIANTS - 1, Math.floor(mix * HUE_VARIANTS));
}

function draw(): void {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const columns = Math.ceil(width / SPACING) + 3;
  const rows = Math.ceil(height / SPACING) + 2;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const stagger = row % 2 === 1 ? SPACING / 2 : 0;
      const baseX = column * SPACING - SPACING + stagger;
      const baseY = row * SPACING - SPACING;
      const nx = baseX / width;
      const ny = baseY / height;

      const offset = pointOffset(nx, ny);
      const x = baseX + offset * 0.35;
      const y = baseY + offset;
      const norm = Math.max(
        0,
        Math.min(1, (offset + BASE_AMPLITUDE * 2.8) / (BASE_AMPLITUDE * 2.8)),
      );
      const hue = hueIndex(nx, ny, column, row);
      const waveTint = Math.round((norm - 0.5) * 4);
      const image = dotImgs[(hue + waveTint + HUE_VARIANTS) % HUE_VARIANTS];
      if (!image) continue;

      ctx.globalAlpha = 0.14 + norm * 0.5;
      ctx.drawImage(
        image,
        x - DOT_RADIUS,
        y - DOT_RADIUS,
        DOT_RADIUS * 2,
        DOT_RADIUS * 2,
      );
    }
  }

  ctx.globalAlpha = 1;
}

function frame(now: number): void {
  if (!running) return;
  raf = window.requestAnimationFrame(frame);
  if (document.hidden || !visible) return;
  if (now - lastFrame < 1000 / TARGET_FPS) return;

  const step = Math.min(3, Math.max(0.25, (now - lastFrame) / (1000 / 60)));
  lastFrame = now;
  time += step;
  updateDrivers(step);
  draw();
}

function start(): void {
  if (running) return;
  running = true;
  lastFrame = performance.now();
  raf = window.requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  if (raf !== 0) {
    window.cancelAnimationFrame(raf);
    raf = 0;
  }
}

function onResize(): void {
  resize();
}

function onVisibility(): void {
  if (document.hidden) stop();
  else if (visible) start();
}

onMounted(() => {
  resize();
  initDrivers();
  start();
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  if (root.value) {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root.value);
    intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? true;
        if (visible) start();
        else stop();
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(root.value);
  }
});

onBeforeUnmount(() => {
  stop();
  window.removeEventListener('resize', onResize);
  document.removeEventListener('visibilitychange', onVisibility);
  resizeObserver?.disconnect();
  intersectionObserver?.disconnect();
});
</script>

<template>
  <div ref="root" class="pointer-events-none relative h-full w-full overflow-hidden">
    <canvas ref="canvas" class="absolute inset-0 block h-full w-full" :data-density="props.density" />
  </div>
</template>
