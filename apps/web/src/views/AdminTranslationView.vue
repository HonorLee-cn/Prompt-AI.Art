<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import { adminPath } from '../lib/adminPath';
import type {
  TranslationAdminConfig,
  TranslationApiConfig,
  TranslationMode,
  TranslationProvider,
  TranslationScope,
} from '../types';

const loading = ref(true);
const config = ref<TranslationAdminConfig | null>(null);
const modeSaving = ref(false);
const previewSaving = ref(false);
const message = ref('');
const error = ref('');

const modalOpen = ref(false);
const editing = ref<TranslationApiConfig | null>(null);
const saving = ref(false);
const formError = ref('');
const form = reactive({
  provider: 'google' as TranslationProvider,
  label: '',
  apiKey: '',
  secretKey: '',
  region: '',
  maxChars: 5000,
  scopes: ['title', 'prompt'] as TranslationScope[],
  enabled: true,
});

const scopeOptions: Array<{ value: TranslationScope; label: string; hint: string }> = [
  { value: 'title', label: '用于标题翻译', hint: '标题、英文标题' },
  { value: 'prompt', label: '用于提示词翻译', hint: '提示词' },
];

const draggingId = ref<string | null>(null);
const dragOverId = ref<string | null>(null);

const modeOptions: Array<{ value: TranslationMode; title: string; detail: string }> = [
  {
    value: 'api',
    title: 'API',
    detail: '只按顺序请求已启用且适用于当前翻译类型的 API。',
  },
  {
    value: 'api_llm',
    title: 'API+LLM API',
    detail: '标题/提示词各自按可用 API 顺序尝试；没有可用或全部失败后使用 LLM API。',
  },
  {
    value: 'llm',
    title: 'LLM API',
    detail: '只使用模型配置中支持翻译的 LLM 进行翻译。',
  },
];

function effectiveScopes(api: TranslationApiConfig): TranslationScope[] {
  return Array.isArray(api.scopes) && api.scopes.length > 0
    ? api.scopes
    : (['title', 'prompt'] as TranslationScope[]);
}

const enabledCount = computed(() => config.value?.apis.filter((api) => api.enabled).length ?? 0);
const titleEnabledCount = computed(
  () => config.value?.apis.filter((api) => api.enabled && effectiveScopes(api).includes('title')).length ?? 0,
);
const promptEnabledCount = computed(
  () => config.value?.apis.filter((api) => api.enabled && effectiveScopes(api).includes('prompt')).length ?? 0,
);

function describe(errorValue: unknown): string {
  return errorValue instanceof Error ? errorValue.message : '操作失败，请稍后重试。';
}

function providerName(provider: TranslationProvider): string {
  if (provider === 'google') return 'Google Translate';
  if (provider === 'volcengine') return '火山引擎文本翻译';
  return 'Microsoft Translator';
}

function providerMark(provider: TranslationProvider): string {
  if (provider === 'google') return 'G';
  if (provider === 'volcengine') return 'V';
  return 'M';
}

function providerTone(provider: TranslationProvider): string {
  if (provider === 'google') return 'border-sky-400/25 bg-sky-500/10 text-sky-200';
  if (provider === 'volcengine') return 'border-amber-400/25 bg-amber-500/10 text-amber-200';
  return 'border-violet-400/25 bg-violet-500/10 text-violet-200';
}

function scopeLabel(scope: TranslationScope): string {
  return scope === 'title' ? '标题' : '提示词';
}

function apiScopes(api: TranslationApiConfig): string {
  return `用于 ${effectiveScopes(api).map(scopeLabel).join(' / ')}`;
}

function apiParams(api: TranslationApiConfig): string {
  if (api.provider === 'volcengine') {
    return [
      api.apiKeyMasked ? `AK ${api.apiKeyMasked}` : 'AK 未设置',
      api.hasSecretKey ? 'SK 已配置' : 'SK 未配置',
      api.region,
      `≤ ${api.maxChars} 字符`,
      apiScopes(api),
    ].filter(Boolean).join(' · ');
  }
  const key = api.apiKeyMasked ? `Key ${api.apiKeyMasked}` : 'Key 未设置';
  return [key, api.region, `≤ ${api.maxChars} 字符`, apiScopes(api)].filter(Boolean).join(' · ');
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const response = await adminApi.translationConfig();
    config.value = response.config;
  } catch (errorValue) {
    error.value = describe(errorValue);
  } finally {
    loading.value = false;
  }
}

async function togglePreview(): Promise<void> {
  if (!config.value || previewSaving.value) return;
  previewSaving.value = true;
  message.value = '';
  error.value = '';
  try {
    const response = await adminApi.setTranslationPreview(!config.value.preview);
    config.value = response.config;
    message.value = response.config.preview ? '翻译预览已开启。' : '翻译预览已关闭。';
  } catch (errorValue) {
    error.value = describe(errorValue);
  } finally {
    previewSaving.value = false;
  }
}

async function chooseMode(mode: TranslationMode): Promise<void> {
  if (!config.value || config.value.mode === mode || modeSaving.value) return;
  modeSaving.value = true;
  message.value = '';
  error.value = '';
  try {
    const response = await adminApi.setTranslationMode(mode);
    config.value = response.config;
    message.value = '调用模式已保存。';
  } catch (errorValue) {
    error.value = describe(errorValue);
  } finally {
    modeSaving.value = false;
  }
}

function openAdd(): void {
  editing.value = null;
  form.provider = 'google';
  form.label = '';
  form.apiKey = '';
  form.secretKey = '';
  form.region = '';
  form.maxChars = 5000;
  form.scopes = ['title', 'prompt'];
  form.enabled = true;
  formError.value = '';
  modalOpen.value = true;
}

function openEdit(api: TranslationApiConfig): void {
  editing.value = api;
  form.provider = api.provider;
  form.label = api.label;
  form.apiKey = '';
  form.secretKey = '';
  form.region = api.region ?? '';
  form.maxChars = api.maxChars;
  form.scopes = [...effectiveScopes(api)];
  form.enabled = api.enabled;
  formError.value = '';
  modalOpen.value = true;
}

function onProviderChange(): void {
  if (form.provider === 'volcengine' && !form.region.trim()) {
    form.region = 'cn-north-1';
  }
}

function closeModal(): void {
  if (!saving.value) modalOpen.value = false;
}

async function submit(): Promise<void> {
  formError.value = '';
  const apiKey = form.apiKey.trim();
  const secretKey = form.secretKey.trim();
  if (!editing.value && !apiKey) {
    formError.value = '请输入 API Key。';
    return;
  }
  if (form.provider === 'microsoft' && !form.region.trim()) {
    formError.value = 'Microsoft Translator 需要填写 Region。';
    return;
  }
  if (form.provider === 'volcengine' && !editing.value && !secretKey) {
    formError.value = '火山引擎文本翻译需要填写 Secret Access Key。';
    return;
  }
  if (form.scopes.length === 0) {
    formError.value = '请至少选择一种用途：标题或提示词。';
    return;
  }
  const maxChars = Number(form.maxChars);
  if (!Number.isInteger(maxChars) || maxChars < 1 || maxChars > 100000) {
    formError.value = '文本长度上限需要是 1–100000 之间的整数。';
    return;
  }

  saving.value = true;
  message.value = '';
  error.value = '';
  try {
    const response = editing.value
      ? await adminApi.updateTranslationApi(editing.value.id, {
          label: form.label.trim() || undefined,
          ...(apiKey ? { apiKey } : {}),
          ...(secretKey ? { secretKey } : {}),
          ...(form.provider !== 'google' ? { region: form.region.trim() } : {}),
          maxChars: Math.trunc(maxChars),
          scopes: [...form.scopes],
          enabled: form.enabled,
        })
      : await adminApi.addTranslationApi({
          provider: form.provider,
          label: form.label.trim() || undefined,
          apiKey,
          ...(secretKey ? { secretKey } : {}),
          ...(form.provider !== 'google' ? { region: form.region.trim() } : {}),
          maxChars: Math.trunc(maxChars),
          scopes: [...form.scopes],
          enabled: form.enabled,
        });

    config.value = response.config;
    modalOpen.value = false;
    message.value = editing.value ? '翻译 API 已更新。' : '翻译 API 已添加。';
  } catch (errorValue) {
    formError.value = describe(errorValue);
  } finally {
    saving.value = false;
  }
}

async function toggle(api: TranslationApiConfig): Promise<void> {
  error.value = '';
  message.value = '';
  try {
    const response = await adminApi.updateTranslationApi(api.id, { enabled: !api.enabled });
    config.value = response.config;
  } catch (errorValue) {
    error.value = describe(errorValue);
  }
}

async function remove(api: TranslationApiConfig): Promise<void> {
  if (!window.confirm(`确定删除「${api.label}」吗？`)) return;
  error.value = '';
  message.value = '';
  try {
    const response = await adminApi.deleteTranslationApi(api.id);
    config.value = response.config;
    message.value = '翻译 API 已删除。';
  } catch (errorValue) {
    error.value = describe(errorValue);
  }
}

function startDrag(id: string): void {
  draggingId.value = id;
}

function dragOver(id: string): void {
  if (draggingId.value && draggingId.value !== id) dragOverId.value = id;
}

async function dropOn(targetId: string): Promise<void> {
  const sourceId = draggingId.value;
  draggingId.value = null;
  dragOverId.value = null;
  if (!config.value || !sourceId || sourceId === targetId) return;

  const previous = config.value.apis;
  const sourceIndex = previous.findIndex((item) => item.id === sourceId);
  const targetIndex = previous.findIndex((item) => item.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return;

  const ordered = [...previous];
  const [moved] = ordered.splice(sourceIndex, 1);
  if (!moved) return;
  ordered.splice(targetIndex, 0, moved);
  config.value = { ...config.value, apis: ordered };

  try {
    const response = await adminApi.reorderTranslationApis(ordered.map((item) => item.id));
    config.value = response.config;
    message.value = '翻译 API 顺序已保存。';
  } catch (errorValue) {
    config.value = { ...config.value, apis: previous };
    error.value = describe(errorValue);
  }
}

function endDrag(): void {
  draggingId.value = null;
  dragOverId.value = null;
}

onMounted(load);
</script>

<template>
  <AdminLayout>
    <div class="space-y-5">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="text-xs uppercase tracking-[0.3em] text-sky-300/80">TRANSLATION</p>
          <h2 class="mt-1 text-xl font-semibold text-neutral-100">翻译配置</h2>
          <p class="mt-1 max-w-2xl text-sm text-neutral-500">
            配置用户中心的提示词翻译能力。翻译 API 按列表顺序依次尝试，失败后自动使用下一个。
          </p>
        </div>
        <button
          type="button"
          class="rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-neutral-950 hover:bg-sky-400"
          @click="openAdd"
        >
          ＋ 添加翻译 API
        </button>
      </div>

      <div v-if="error" class="rounded-xl border border-rose-400/20 bg-rose-500/5 px-4 py-3 text-sm text-rose-200">
        {{ error }}
      </div>
      <div v-if="message" class="rounded-xl border border-emerald-400/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-200">
        {{ message }}
      </div>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-medium text-neutral-200">调用模式</h3>
            <p class="mt-1 text-xs text-neutral-500">选择翻译时优先使用哪一类服务。</p>
          </div>
          <span v-if="modeSaving" class="text-xs text-neutral-500">保存中…</span>
        </div>

        <div class="mt-4 grid gap-3 md:grid-cols-3">
          <button
            v-for="option in modeOptions"
            :key="option.value"
            type="button"
            class="rounded-2xl border p-4 text-left transition"
            :class="
              config?.mode === option.value
                ? 'border-sky-400/50 bg-sky-500/10'
                : 'border-white/10 bg-white/[0.02] hover:border-white/20'
            "
            :disabled="modeSaving"
            @click="chooseMode(option.value)"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-medium text-neutral-100">{{ option.title }}</span>
              <span
                class="h-2.5 w-2.5 rounded-full"
                :class="config?.mode === option.value ? 'bg-sky-300' : 'bg-white/20'"
              />
            </div>
            <p class="mt-2 text-xs leading-5 text-neutral-500">{{ option.detail }}</p>
          </button>
        </div>

        <p
          v-if="config?.mode === 'api' && enabledCount === 0"
          class="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200"
        >
          当前为“仅 API”模式，但没有启用的翻译 API，用户翻译时会提示服务不可用。
        </p>

        <p class="mt-4 text-xs text-neutral-600">
          “LLM API”使用
          <RouterLink :to="adminPath('/ai')" class="text-sky-300 hover:text-sky-200">模型配置</RouterLink>
          中配置的模型。当前启用 {{ enabledCount }} 个 API，其中标题可用 {{ titleEnabledCount }} 个、提示词可用
          {{ promptEnabledCount }} 个。
        </p>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-medium text-neutral-200">翻译预览</h3>
            <p class="mt-1 max-w-2xl text-xs leading-5 text-neutral-500">
              开启后，管理员在提示词编辑器中点击翻译，会先显示完整的 LLM 提示词与请求参数，确认后才执行翻译。关闭后直接执行翻译。
            </p>
          </div>
          <div class="flex items-center gap-3">
            <span v-if="previewSaving" class="text-xs text-neutral-500">保存中…</span>
            <button
              type="button"
              role="switch"
              :aria-checked="config?.preview !== false"
              class="relative h-6 w-11 shrink-0 rounded-full border transition"
              :class="config?.preview !== false ? 'border-sky-400/40 bg-sky-500/30' : 'border-white/10 bg-white/10'"
              :title="config?.preview !== false ? '点击关闭翻译预览' : '点击开启翻译预览'"
              :disabled="previewSaving"
              @click="togglePreview"
            >
              <span
                class="absolute top-1 left-1 h-4 w-4 rounded-full bg-white transition"
                :class="config?.preview !== false ? 'translate-x-5' : 'translate-x-0'"
              />
            </button>
          </div>
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-medium text-neutral-200">可用翻译 API</h3>
            <p class="mt-1 text-xs text-neutral-500">
              可以添加多个同类型配置；拖动左侧手柄调整调用顺序。标题与提示词分别按“用途”选择可用 API。
            </p>
          </div>
          <span class="text-xs text-neutral-600">{{ config?.apis.length ?? 0 }} 个配置</span>
        </div>

        <div v-if="loading" class="mt-4 h-28 animate-pulse rounded-xl border border-white/5 bg-white/[0.03]" />
        <div
          v-else-if="!config?.apis.length"
          class="mt-4 rounded-xl border border-dashed border-white/10 px-6 py-10 text-center text-sm text-neutral-500"
        >
          还没有翻译 API。点击右上角“添加翻译 API”开始配置。
        </div>
        <ul v-else class="mt-4 space-y-2">
          <li
            v-for="api in config.apis"
            :key="api.id"
            draggable="true"
            class="flex flex-wrap items-center gap-3 rounded-xl border bg-white/[0.02] px-3 py-3 transition"
            :class="[
              draggingId === api.id ? 'opacity-50' : '',
              dragOverId === api.id ? 'border-sky-400/50' : 'border-white/10',
            ]"
            @dragstart="startDrag(api.id)"
            @dragover.prevent="dragOver(api.id)"
            @drop.prevent="dropOn(api.id)"
            @dragend="endDrag"
          >
            <span class="cursor-grab select-none px-1 text-neutral-600" title="拖动排序">⋮⋮</span>
            <span
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-sm font-semibold"
              :class="providerTone(api.provider)"
            >
              {{ providerMark(api.provider) }}
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-medium text-neutral-200">{{ api.label }}</span>
                <span class="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-neutral-500">
                  {{ providerName(api.provider) }}
                </span>
                <span
                  v-for="scope in effectiveScopes(api)"
                  :key="scope"
                  class="rounded-full border border-sky-400/20 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200"
                >
                  {{ scopeLabel(scope) }}
                </span>
                <span
                  v-if="!api.hasKey"
                  class="rounded-full border border-amber-400/20 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200"
                >
                  缺少 Key
                </span>
              </div>
              <p class="mt-1 truncate text-xs text-neutral-500">{{ apiParams(api) }}</p>
            </div>

            <button
              type="button"
              role="switch"
              :aria-checked="api.enabled"
              class="relative h-6 w-11 shrink-0 rounded-full border transition"
              :class="api.enabled ? 'border-sky-400/40 bg-sky-500/30' : 'border-white/10 bg-white/10'"
              :title="api.enabled ? '点击停用' : '点击启用'"
              @click="toggle(api)"
            >
              <span
                class="absolute top-1 left-1 h-4 w-4 rounded-full bg-white transition"
                :class="api.enabled ? 'translate-x-5' : 'translate-x-0'"
              />
            </button>
            <button
              type="button"
              class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
              @click="openEdit(api)"
            >
              编辑
            </button>
            <button
              type="button"
              class="rounded-lg border border-rose-400/20 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-500/10"
              @click="remove(api)"
            >
              删除
            </button>
          </li>
        </ul>
      </section>
    </div>

    <Teleport to="body">
      <div
        v-if="modalOpen"
        class="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-6 backdrop-blur-sm"
        v-backdrop-close="closeModal"
      >
        <form
          class="max-h-[calc(100dvh-3rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-neutral-950 p-6 shadow-2xl"
          @submit.prevent="submit"
        >
        <div class="flex items-start justify-between gap-4">
          <div>
            <h3 class="text-lg font-semibold text-neutral-100">
              {{ editing ? '编辑翻译 API' : '添加翻译 API' }}
            </h3>
            <p class="mt-1 text-xs text-neutral-500">
              Key 会加密保存；列表只显示掩码。
            </p>
          </div>
          <button type="button" class="text-xl leading-none text-neutral-500 hover:text-white" @click="closeModal">
            ×
          </button>
        </div>

        <div class="mt-5 space-y-4">
          <label class="block space-y-1.5 text-xs text-neutral-500">
            API 类型
            <select
              v-model="form.provider"
              :disabled="Boolean(editing)"
              @change="onProviderChange"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50 disabled:opacity-60"
            >
              <option value="google">Google Translate</option>
              <option value="microsoft">Microsoft Translator</option>
              <option value="volcengine">火山引擎文本翻译</option>
            </select>
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-500">
            显示名称（可选）
            <input
              v-model="form.label"
              maxlength="50"
              placeholder="例如：Google 免费账户 1"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-500">
            {{ form.provider === 'volcengine' ? 'Access Key ID' : 'API Key' }}
            <input
              v-model="form.apiKey"
              type="password"
              autocomplete="new-password"
              :placeholder="editing ? '留空则不修改' : (form.provider === 'volcengine' ? '输入 Access Key ID' : '输入 API Key')"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>

          <label v-if="form.provider === 'volcengine'" class="block space-y-1.5 text-xs text-neutral-500">
            Secret Access Key
            <input
              v-model="form.secretKey"
              type="password"
              autocomplete="new-password"
              :placeholder="editing ? '留空则不修改' : '输入 Secret Access Key'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
            <span class="text-[11px] leading-5 text-neutral-600">
              火山引擎使用 Access Key ID / Secret Access Key 进行请求签名，不会以明文保存。
            </span>
          </label>

          <label v-if="form.provider === 'microsoft' || form.provider === 'volcengine'" class="block space-y-1.5 text-xs text-neutral-500">
            {{ form.provider === 'volcengine' ? 'Region（默认 cn-north-1）' : 'Azure Region' }}
            <input
              v-model="form.region"
              maxlength="50"
              :placeholder="form.provider === 'volcengine' ? 'cn-north-1' : '例如：eastasia'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-500">
            文本长度上限（字符）
            <input
              v-model.number="form.maxChars"
              type="number"
              min="1"
              max="100000"
              step="1"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
            <span class="text-[11px] leading-5 text-neutral-600">
              待翻译文本超过此长度时跳过该 API，默认 5000，最大 100000。
            </span>
          </label>

          <div class="space-y-2">
            <span class="block text-xs text-neutral-500">用途</span>
            <div class="grid gap-2 sm:grid-cols-2">
              <label
                v-for="scope in scopeOptions"
                :key="scope.value"
                class="flex cursor-pointer items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-xs text-neutral-300"
              >
                <input v-model="form.scopes" type="checkbox" :value="scope.value" class="mt-0.5 accent-sky-400" />
                <span>
                  <span class="block font-medium text-neutral-200">{{ scope.label }}</span>
                  <span class="mt-0.5 block text-[11px] text-neutral-600">{{ scope.hint }}</span>
                </span>
              </label>
            </div>
            <p class="text-[11px] leading-5 text-neutral-600">
              至少选择一项。API+LLM 模式下，若当前类型没有可用 API 或全部失败，会自动使用 LLM
              API。例如只勾选“标题”，标题会走 API，提示词会直接走 LLM。
            </p>
          </div>

          <label class="flex items-center gap-2 text-xs text-neutral-400">
            <input v-model="form.enabled" type="checkbox" class="accent-sky-400" />
            启用此配置
          </label>

          <p class="text-xs leading-5 text-neutral-600">
            Google 使用 Cloud Translation Basic；Microsoft 使用 Azure Translator；火山引擎使用文本翻译 API（每月 200 万字符免费额度）。请确认对应项目已开通服务。
            <template v-if="form.provider === 'google'">
              <a
                href="https://console.cloud.google.com/apis/library/translate.googleapis.com"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >申请 / 开通 Google 翻译</a>
              <span class="mx-1 text-neutral-700">·</span>
              <a
                href="https://cloud.google.com/translate/docs/setup"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >申请文档</a>
            </template>
            <template v-else-if="form.provider === 'microsoft'">
              <a
                href="https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >申请 / 创建 Azure Translator</a>
              <span class="mx-1 text-neutral-700">·</span>
              <a
                href="https://learn.microsoft.com/azure/ai-services/translator/translator-overview"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >申请文档</a>
            </template>
            <template v-else>
              <a
                href="https://console.volcengine.com/translate"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >开通火山引擎机器翻译</a>
              <span class="mx-1 text-neutral-700">·</span>
              <a
                href="https://www.volcengine.com/docs/4640/65067"
                target="_blank"
                rel="noopener noreferrer"
                class="text-sky-300 underline underline-offset-2 hover:text-sky-200"
              >API 文档</a>
            </template>
          </p>
          <p v-if="formError" class="text-xs text-rose-300">{{ formError }}</p>
        </div>

        <div class="mt-6 flex justify-end gap-2">
          <button
            type="button"
            class="rounded-xl border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
            :disabled="saving"
            @click="closeModal"
          >
            取消
          </button>
          <button
            type="submit"
            class="rounded-xl bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
            :disabled="saving"
          >
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </div>
        </form>
      </div>
    </Teleport>
  </AdminLayout>
</template>
