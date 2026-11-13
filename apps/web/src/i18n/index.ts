import { createI18n } from 'vue-i18n';

export const SUPPORTED_LOCALES = ['zh-CN', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

const messages = {
  'zh-CN': {
    app: {
      name: 'Prompt-AI.ART',
      tagline: '收录、整理、复用你的 AI 生图提示词',
      description: '一个轻量的提示词资产库：Web 收录、Chrome 扩展一键采集、ComfyUI 节点直接选词。',
    },
    health: {
      loading: '正在检查 API…',
      ok: 'API 已连接',
      error: 'API 未连接',
      version: '版本',
      env: '环境',
    },
    features: {
      web: { title: 'Web 画廊', body: '公开提示词与结果图，按标签与关键词检索。' },
      ext: { title: 'Chrome 扩展', body: '在浏览网页时随手收录提示词与图片。' },
      comfy: { title: 'ComfyUI 节点', body: '在工作流里直接选词、存词，本地离线可用。' },
    },
    actions: {
      switchLanguage: 'English',
      stage: '当前阶段：S0 工程地基',
    },
  },
  en: {
    app: {
      name: 'Prompt-AI.ART',
      tagline: 'Collect, organize and reuse your AI image prompts',
      description:
        'A lightweight prompt library: collect on the web, capture with the Chrome extension, pick prompts inside ComfyUI.',
    },
    health: {
      loading: 'Checking API…',
      ok: 'API connected',
      error: 'API offline',
      version: 'Version',
      env: 'Env',
    },
    features: {
      web: { title: 'Web gallery', body: 'Browse public prompts with tags and keyword search.' },
      ext: { title: 'Chrome extension', body: 'Capture prompts and images while browsing.' },
      comfy: {
        title: 'ComfyUI node',
        body: 'Pick and save prompts inside your workflow, offline first.',
      },
    },
    actions: {
      switchLanguage: '中文',
      stage: 'Current stage: S0 foundation',
    },
  },
} as const;

function detectLocale(): Locale {
  const saved = localStorage.getItem('promptai.locale');
  if (saved === 'zh-CN' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export const i18n = createI18n({
  legacy: false,
  locale: detectLocale(),
  fallbackLocale: 'zh-CN',
  messages,
});
