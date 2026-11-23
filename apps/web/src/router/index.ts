import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { i18n, type Locale } from '../i18n';
import { adminPath } from '../lib/adminPath';

interface RouteDef {
  path: string;
  name: string;
  component: RouteRecordRaw['component'];
  props?: RouteRecordRaw['props'];
}

const defs: RouteDef[] = [
  { path: '/', name: 'landing', component: () => import('../views/LandingView.vue') },
  { path: '/gallery', name: 'gallery', component: () => import('../views/HomeView.vue') },
  { path: '/share', name: 'share', component: () => import('../views/ShareLinksView.vue') },
  {
    path: '/p/:slug',
    name: 'prompt',
    component: () => import('../views/PromptView.vue'),
    props: (route) => ({ identifier: route.params.slug }),
  },
  {
    path: '/i/:code',
    name: 'short',
    component: () => import('../views/PromptView.vue'),
    props: (route) => ({ identifier: route.params.code }),
  },
  {
    path: '/tags/:slug',
    name: 'tag',
    component: () => import('../views/HomeView.vue'),
    props: (route) => ({ initialTag: route.params.slug }),
  },
  {
    path: '/u/:username',
    name: 'user',
    component: () => import('../views/UserProfileView.vue'),
    props: (route) => {
      const raw = route.params.username;
      const username = (Array.isArray(raw) ? raw[0] : raw) ?? '';
      return { username };
    },
  },
  { path: '/search', name: 'search', component: () => import('../views/HomeView.vue') },
  { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
  { path: '/register', name: 'register', component: () => import('../views/RegisterView.vue') },
  { path: '/forgot', name: 'forgot', component: () => import('../views/ForgotView.vue') },
  { path: '/reset', name: 'reset', component: () => import('../views/ResetView.vue') },
  { path: '/verify', name: 'verify', component: () => import('../views/VerifyView.vue') },
  { path: '/me', name: 'me', component: () => import('../views/MeRedirectView.vue') },
  {
    path: '/me/prompts',
    name: 'me-prompts',
    component: () => import('../views/MePromptsView.vue'),
  },
  {
    path: '/me/prompts/new',
    name: 'me-prompt-new',
    component: () => import('../views/PromptEditorView.vue'),
  },
  {
    path: '/me/prompts/:id/edit',
    name: 'me-prompt-edit',
    component: () => import('../views/PromptEditorView.vue'),
    props: (route) => ({ promptId: route.params.id }),
  },
  {
    path: '/me/reverse',
    name: 'me-reverse',
    component: () => import('../views/ReverseView.vue'),
  },
  {
    path: '/me/favorites',
    name: 'me-favorites',
    component: () => import('../views/MeFavoritesView.vue'),
  },
  {
    path: '/me/settings',
    name: 'me-settings',
    component: () => import('../views/MeSettingsView.vue'),
  },
  {
    path: '/me/api-keys',
    name: 'me-api-keys',
    component: () => import('../views/MeApiKeysView.vue'),
  },
  {
    path: adminPath(''),
    name: 'admin',
    component: () => import('../views/AdminReviewView.vue'),
  },
  {
    path: adminPath('/content'),
    name: 'admin-content',
    component: () => import('../views/AdminContentView.vue'),
  },
  {
    path: adminPath('/tags'),
    name: 'admin-tags',
    component: () => import('../views/AdminTagsView.vue'),
  },
  {
    path: adminPath('/users'),
    name: 'admin-users',
    component: () => import('../views/AdminUsersView.vue'),
  },
  {
    path: adminPath('/media'),
    name: 'admin-media',
    component: () => import('../views/AdminMediaView.vue'),
  },
  {
    path: adminPath('/share-links'),
    name: 'admin-share-links',
    component: () => import('../views/AdminShareLinksView.vue'),
  },
  {
    path: adminPath('/ai'),
    name: 'admin-ai',
    component: () => import('../views/AdminAiView.vue'),
  },
  {
    path: adminPath('/settings'),
    name: 'admin-settings',
    component: () => import('../views/AdminSettingsView.vue'),
  },
  {
    path: adminPath('/translation'),
    name: 'admin-translation',
    component: () => import('../views/AdminTranslationView.vue'),
  },
  {
    path: adminPath('/prompts/reverse'),
    name: 'admin-reverse-prompt',
    component: () => import('../views/AdminPromptSettingView.vue'),
    props: { kind: 'reverse' },
  },
  {
    path: adminPath('/prompts/translation'),
    name: 'admin-translation-prompt',
    component: () => import('../views/AdminPromptSettingView.vue'),
    props: { kind: 'translation' },
  },
  {
    path: '/chrome-extension',
    name: 'chrome-extension',
    component: () => import('../views/ModulePageView.vue'),
    props: { kind: 'chrome' },
  },
  {
    path: '/comfyui',
    name: 'comfyui',
    component: () => import('../views/ModulePageView.vue'),
    props: { kind: 'comfyui' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'notFound',
    component: () => import('../views/NotFoundView.vue'),
  },
];

const routes: RouteRecordRaw[] = [];

for (const prefix of ['', '/en']) {
  for (const def of defs) {
    const path = def.path === '/' ? (prefix === '' ? '/' : '/en') : `${prefix}${def.path}`;

    routes.push({
      path,
      name: prefix === '' ? def.name : `en-${def.name}`,
      component: def.component,
      props: def.props,
      meta: { locale: prefix === '' ? 'zh-CN' : 'en' },
    } as RouteRecordRaw);
  }
}

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, _from, savedPosition) =>
    savedPosition ?? (to.hash ? { el: to.hash } : { top: 0 }),
});

let initialRedirectDone = false;

router.beforeEach((to) => {
  if (!initialRedirectDone) {
    initialRedirectDone = true;
    if (to.path === '/' && localStorage.getItem('promptai.locale') === 'en') {
      return '/en';
    }
  }

  const locale = (to.meta.locale as Locale | undefined) ?? 'zh-CN';
  i18n.global.locale.value = locale;
  document.documentElement.lang = locale;
  localStorage.setItem('promptai.locale', locale);
  return true;
});

export function localePath(path: string): string {
  const isEnglish = i18n.global.locale.value === 'en';
  if (!isEnglish) return path;
  return path === '/' ? '/en' : `/en${path}`;
}

export function switchLocalePath(currentPath: string, locale: Locale): string {
  if (locale === 'en') {
    return currentPath === '/' ? '/en' : `/en${currentPath}`;
  }
  return currentPath.replace(/^\/en(?=\/|$)/, '') || '/';
}

export default router;
