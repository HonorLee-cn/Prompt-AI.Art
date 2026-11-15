<template>
  <div class="hero-gradient relative h-full w-full overflow-hidden">
    <div class="hero-photo" aria-hidden="true" />
    <div class="hero-glow hero-glow-cyan" aria-hidden="true" />
    <div class="hero-glow hero-glow-violet" aria-hidden="true" />
    <div class="hero-glow hero-glow-gold" aria-hidden="true" />
    <div class="hero-top-veil" aria-hidden="true" />
    <div class="hero-left-veil" aria-hidden="true" />
    <div class="hero-bottom-fade" aria-hidden="true" />
  </div>
</template>

<style scoped>
.hero-gradient {
  background:
    radial-gradient(ellipse at 58% -10%, rgba(63, 108, 190, 0.32), transparent 52%),
    linear-gradient(118deg, #070912 0%, #0d0b22 48%, #07101a 100%);
}

.hero-photo {
  position: absolute;
  inset: -2%;
  background: url('/gallery-hero.jpg') center 46% / cover no-repeat;
  opacity: 0.94;
  transform: scale(1.02);
}

.hero-glow {
  position: absolute;
  border-radius: 999px;
  filter: blur(90px);
  pointer-events: none;
  mix-blend-mode: screen;
}

.hero-glow-cyan {
  top: -46%;
  left: -6%;
  width: 54%;
  height: 130%;
  background: radial-gradient(
    circle at 40% 45%,
    rgba(34, 211, 238, 0.72),
    rgba(37, 99, 235, 0.45) 48%,
    transparent 72%
  );
  opacity: 0.26;
}

.hero-glow-violet {
  top: -52%;
  right: -12%;
  width: 62%;
  height: 140%;
  background: radial-gradient(
    circle at 55% 42%,
    rgba(217, 70, 239, 0.58),
    rgba(124, 58, 237, 0.5) 45%,
    transparent 72%
  );
  opacity: 0.24;
}

.hero-glow-gold {
  bottom: -68%;
  left: 30%;
  width: 58%;
  height: 105%;
  background: radial-gradient(
    circle at 48% 40%,
    rgba(251, 191, 36, 0.52),
    rgba(244, 114, 182, 0.44) 46%,
    transparent 72%
  );
  opacity: 0.16;
}

.hero-top-veil {
  position: absolute;
  inset: 0 0 auto;
  height: 170px;
  background: linear-gradient(to bottom, rgba(8, 9, 18, 0.78), transparent);
}

.hero-left-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(7, 8, 18, 0.9) 0%,
    rgba(7, 8, 18, 0.66) 34%,
    rgba(7, 8, 18, 0.18) 72%,
    rgba(7, 8, 18, 0.04) 100%
  );
}

.hero-bottom-fade {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 64%;
  background: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(10, 10, 10, 0.2) 38%,
    rgba(10, 10, 10, 0.74) 72%,
    #0a0a0a 100%
  );
}
</style>
