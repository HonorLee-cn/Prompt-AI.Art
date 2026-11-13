<template>
  <div class="h-full w-full overflow-hidden">
    <svg
      class="h-full w-full"
      viewBox="0 0 1440 500"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hero-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#070916" />
          <stop offset="0.45" stop-color="#15112f" />
          <stop offset="1" stop-color="#090b1b" />
        </linearGradient>

        <linearGradient id="wave-cyan" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stop-color="#1d5f9e" />
          <stop offset="0.45" stop-color="#36c5dd" />
          <stop offset="1" stop-color="#6a7df0" />
        </linearGradient>

        <linearGradient id="wave-pink" x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stop-color="#7a2a85" />
          <stop offset="0.4" stop-color="#f06ca9" />
          <stop offset="0.72" stop-color="#f6c28b" />
          <stop offset="1" stop-color="#d9a0ff" />
        </linearGradient>

        <linearGradient id="wave-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#f3a23c" />
          <stop offset="0.45" stop-color="#ffe7a1" />
          <stop offset="1" stop-color="#f7b06e" />
        </linearGradient>

        <linearGradient id="wave-violet" x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0" stop-color="#6c58d8" />
          <stop offset="0.52" stop-color="#b97ee8" />
          <stop offset="1" stop-color="#4e9fe6" />
        </linearGradient>

        <radialGradient id="orb-gold">
          <stop offset="0" stop-color="#fff5c4" />
          <stop offset="0.38" stop-color="#ffd47d" />
          <stop offset="1" stop-color="#d77b40" stop-opacity="0" />
        </radialGradient>

        <radialGradient id="orb-pink">
          <stop offset="0" stop-color="#ffe1f4" />
          <stop offset="0.38" stop-color="#f2a4d2" />
          <stop offset="1" stop-color="#7c5edb" stop-opacity="0" />
        </radialGradient>

        <radialGradient id="orb-blue">
          <stop offset="0" stop-color="#dcfbff" />
          <stop offset="0.4" stop-color="#79d8e9" />
          <stop offset="1" stop-color="#3c5ecd" stop-opacity="0" />
        </radialGradient>

        <linearGradient id="hero-veil" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#070812" stop-opacity="0.92" />
          <stop offset="0.34" stop-color="#070812" stop-opacity="0.66" />
          <stop offset="0.72" stop-color="#070812" stop-opacity="0.16" />
          <stop offset="1" stop-color="#070812" stop-opacity="0.04" />
        </linearGradient>

        <linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.46" stop-color="#0a0a0a" stop-opacity="0" />
          <stop offset="0.56" stop-color="#0a0a0a" stop-opacity="0.18" />
          <stop offset="0.63" stop-color="#0a0a0a" stop-opacity="0.65" />
          <stop offset="0.68" stop-color="#0a0a0a" stop-opacity="1" />
          <stop offset="1" stop-color="#0a0a0a" stop-opacity="1" />
        </linearGradient>

        <filter id="hero-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>

      <rect width="1440" height="500" fill="url(#hero-sky)" />

      <g filter="url(#hero-soft)" opacity="0.8">
        <circle cx="196" cy="54" r="64" fill="url(#orb-gold)" />
        <circle cx="612" cy="34" r="86" fill="url(#orb-pink)" />
        <circle cx="1035" cy="58" r="72" fill="url(#orb-blue)" />
        <circle cx="1335" cy="38" r="48" fill="url(#orb-gold)" />
      </g>

      <g fill="#e8f7ff">
        <circle cx="88" cy="92" r="1.4" opacity="0.7" />
        <circle cx="146" cy="38" r="1.1" opacity="0.5" />
        <circle cx="284" cy="34" r="1.8" opacity="0.8" />
        <circle cx="352" cy="92" r="1.2" opacity="0.5" />
        <circle cx="430" cy="46" r="1.6" opacity="0.65" />
        <circle cx="518" cy="88" r="1.1" opacity="0.5" />
        <circle cx="690" cy="26" r="1.7" opacity="0.7" />
        <circle cx="746" cy="92" r="1.2" opacity="0.5" />
        <circle cx="862" cy="42" r="1.4" opacity="0.65" />
        <circle cx="930" cy="88" r="1.1" opacity="0.45" />
        <circle cx="1104" cy="30" r="1.6" opacity="0.7" />
        <circle cx="1188" cy="72" r="1.2" opacity="0.5" />
        <circle cx="1260" cy="34" r="1.8" opacity="0.8" />
        <circle cx="1392" cy="92" r="1.3" opacity="0.6" />
      </g>

      <path
        d="M-80 176 C 180 94 340 274 620 196 C 890 120 1100 236 1520 142 L1520 500 L-80 500 Z"
        fill="url(#wave-violet)"
        opacity="0.64"
      />
      <path
        d="M-80 214 C 190 136 372 314 638 232 C 906 150 1140 266 1520 190 L1520 500 L-80 500 Z"
        fill="url(#wave-cyan)"
        opacity="0.7"
      />
      <path
        d="M-80 252 C 182 184 358 326 624 262 C 892 198 1110 302 1520 232 L1520 500 L-80 500 Z"
        fill="url(#wave-pink)"
        opacity="0.8"
      />
      <path
        d="M-80 286 C 190 238 380 322 650 282 C 930 240 1140 318 1520 264 L1520 500 L-80 500 Z"
        fill="url(#wave-gold)"
        opacity="0.68"
      />

      <g fill="none" stroke-linecap="round">
        <path
          d="M-40 206 C 190 130 360 292 640 218 C 910 145 1120 258 1500 174"
          stroke="#8de9ff"
          stroke-width="1.4"
          opacity="0.42"
        />
        <path
          d="M-30 264 C 200 208 380 316 655 252 C 940 190 1140 288 1490 224"
          stroke="#ffdfa0"
          stroke-width="1.2"
          opacity="0.36"
        />
      </g>

      <g fill="#ffe7b0" filter="url(#hero-soft)" opacity="0.7">
        <circle cx="1120" cy="240" r="10" />
        <circle cx="1186" cy="272" r="6" />
        <circle cx="410" cy="240" r="7" />
      </g>

      <rect width="1440" height="500" fill="url(#hero-veil)" />
      <rect width="1440" height="500" fill="url(#hero-fade)" />
    </svg>
  </div>
</template>
