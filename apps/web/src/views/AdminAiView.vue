<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { LlmConfig } from '../types';

const loading = ref(true);
const saving = ref(false);
const notice = ref('');
const error = ref('');

const configs = ref<LlmConfig[]>([]);
const modalOpen = ref(false);
const editingId = ref<string | null>(null);
const formError = ref('');

const modelOptions = ref<string[]>([]);
const loadingModels = ref(false);
const modelMessage = ref('');
const DEFAULT_EFFORTS = ['minimal', 'low', 'medium', 'high'];
const DISABLED_EFFORT = 'disabled';
const effortOptions = ref<string[]>(withDisabledEffort(DEFAULT_EFFORTS));
const effortSource = ref<'remote' | 'fallback'>('fallback');
const loadingEfforts = ref(false);
const effortMessage = ref('常用档位：minimal / low / medium / high；disabled 表示关闭思考');

const busyId = ref<string | null>(null);
const testMessages = reactive<Record<string, string>>({});
const dragId = ref<string | null>(null);
const dragOverId = ref<string | null>(null);

function withDisabledEffort(options: string[]): string[] {
  return [...new Set([...options, DISABLED_EFFORT])];
}

const form = reactive({
  label: '',
  baseUrl: '',
  model: '',
  apiKey: '',
  enabled: true,
  reverse: true,
  translate: true,
  reasoningEffort: '',
  maxTokens: 2000,
  temperature: 0.2,
});

function resetForm(): void {
  form.label = '';
  form.baseUrl = '';
  form.model = '';
  form.apiKey = '';
  form.enabled = true;
  form.reverse = true;
  form.translate = true;
  form.reasoningEffort = '';
  form.maxTokens = 2000;
  form.temperature = 0.2;
  modelOptions.value = [];
  modelMessage.value = '';
  effortOptions.value = withDisabledEffort(DEFAULT_EFFORTS);
  effortSource.value = 'fallback';
  effortMessage.value = '常用档位：minimal / low / medium / high；disabled 表示关闭思考';
  formError.value = '';
}

function applyConfigs(next: LlmConfig[]): void {
  configs.value = next;
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const response = await adminApi.llmConfigs();
    applyConfigs(response.configs);
  } catch (value) {
    error.value = value instanceof Error ? value.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

function openAdd(): void {
  editingId.value = null;
  resetForm();
  modalOpen.value = true;
}

function openEdit(config: LlmConfig): void {
  editingId.value = config.id;
  resetForm();
  form.label = config.label;
  form.baseUrl = config.baseUrl;
  form.model = config.model;
  form.enabled = config.enabled;
  form.reverse = config.reverse;
  form.translate = config.translate;
  form.reasoningEffort = config.reasoningEffort ?? '';
  form.maxTokens = config.maxTokens;
  form.temperature = config.temperature;
  if (form.reasoningEffort && !effortOptions.value.includes(form.reasoningEffort)) {
    effortOptions.value = [form.reasoningEffort, ...effortOptions.value];
  }
  modalOpen.value = true;
}

function closeModal(): void {
  if (saving.value) return;
  modalOpen.value = false;
}

async function loadModels(): Promise<void> {
  const baseUrl = form.baseUrl.trim();
  if (!baseUrl) {
    modelMessage.value = '请先填写 Base URL';
    return;
  }
  const typedKey = form.apiKey.trim();
  const editing = editingId.value
    ? configs.value.find((item) => item.id === editingId.value)
    : undefined;
  if (!typedKey && !editing) {
    modelMessage.value = '请先填写 API Key';
    return;
  }
  if (!typedKey && editing && baseUrl !== editing.baseUrl) {
    modelMessage.value = '修改 Base URL 后请填写 API Key';
    return;
  }

  loadingModels.value = true;
  modelMessage.value = '';
  try {
    const result = await adminApi.aiModels({
      ...(typedKey ? { baseUrl, apiKey: typedKey } : { configId: editingId.value ?? undefined }),
    });
    modelOptions.value = result.models;
    modelMessage.value = `已获取 ${result.count} 个模型`;
  } catch (value) {
    modelMessage.value = value instanceof Error ? `获取失败：${value.message}` : '获取失败，请检查配置';
  } finally {
    loadingModels.value = false;
  }
}

async function loadReasoningEfforts(): Promise<void> {
  const baseUrl = form.baseUrl.trim();
  const model = form.model.trim();
  if (!baseUrl) {
    effortMessage.value = '请先填写 Base URL';
    return;
  }
  if (!model) {
    effortMessage.value = '请先填写模型 ID';
    return;
  }
  const typedKey = form.apiKey.trim();
  const editing = editingId.value
    ? configs.value.find((item) => item.id === editingId.value)
    : undefined;
  if (!typedKey && !editing) {
    effortMessage.value = '请先填写 API Key';
    return;
  }
  if (!typedKey && editing && baseUrl !== editing.baseUrl) {
    effortMessage.value = '修改 Base URL 后请填写 API Key';
    return;
  }

  loadingEfforts.value = true;
  effortMessage.value = '正在获取远端能力…';
  try {
    const result = await adminApi.reasoningEfforts({
      model,
      ...(typedKey ? { baseUrl, apiKey: typedKey } : { configId: editingId.value ?? undefined }),
    });
    effortOptions.value = withDisabledEffort(result.efforts);
    effortSource.value = result.source;
    if (form.reasoningEffort && !effortOptions.value.includes(form.reasoningEffort)) {
      effortOptions.value = [form.reasoningEffort, ...effortOptions.value];
    }
    effortMessage.value =
      result.source === 'remote'
        ? `远端提供 ${result.efforts.length} 档思考强度，可额外选择 disabled`
        : '远端未提供，已使用常用档位 minimal / low / medium / high，可额外选择 disabled';
  } catch (value) {
    effortOptions.value = withDisabledEffort(DEFAULT_EFFORTS);
    effortSource.value = 'fallback';
    effortMessage.value = `获取失败，已使用常用档位（可手动选择 disabled）${value instanceof Error ? `：${value.message}` : ''}`;
  } finally {
    loadingEfforts.value = false;
  }
}

async function submit(): Promise<void> {
  formError.value = '';
  if (!form.baseUrl.trim()) {
    formError.value = '请填写 Base URL';
    return;
  }
  if (!form.model.trim()) {
    formError.value = '请填写模型 ID';
    return;
  }
  if (!editingId.value && !form.apiKey.trim()) {
    formError.value = '请填写 API Key';
    return;
  }
  if (!form.reverse && !form.translate) {
    formError.value = '请至少选择一种用途：图片反推或翻译';
    return;
  }
  if (!Number.isFinite(form.maxTokens) || form.maxTokens < 1 || form.maxTokens > 32768) {
    formError.value = '最大 Token 需在 1–32768 之间';
    return;
  }
  if (!Number.isFinite(form.temperature) || form.temperature < 0 || form.temperature > 2) {
    formError.value = '温度需在 0–2 之间';
    return;
  }

  saving.value = true;
  try {
    const payload: Record<string, unknown> = {
      label: form.label.trim() || undefined,
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      enabled: form.enabled,
      reverse: form.reverse,
      translate: form.translate,
      reasoningEffort: form.reasoningEffort.trim() || null,
      maxTokens: form.maxTokens,
      temperature: form.temperature,
    };
    if (form.apiKey.trim()) payload['apiKey'] = form.apiKey.trim();
    const response = editingId.value
      ? await adminApi.updateLlmConfig(editingId.value, payload)
      : await adminApi.addLlmConfig(payload);
    applyConfigs(response.configs);
    modalOpen.value = false;
    notice.value = editingId.value ? '模型配置已更新' : '模型配置已添加';
  } catch (value) {
    formError.value = value instanceof Error ? value.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

async function toggle(config: LlmConfig): Promise<void> {
  busyId.value = config.id;
  try {
    const response = await adminApi.updateLlmConfig(config.id, { enabled: !config.enabled });
    applyConfigs(response.configs);
  } catch (value) {
    notice.value = value instanceof Error ? value.message : '更新失败';
  } finally {
    busyId.value = null;
  }
}

async function test(config: LlmConfig): Promise<void> {
  busyId.value = config.id;
  testMessages[config.id] = '测试中…';
  try {
    const result = await adminApi.testLlmConfig(config.id);
    testMessages[config.id] = `连接成功 · ${result.model} · ${result.latencyMs}ms`;
  } catch (value) {
    testMessages[config.id] =
      value instanceof Error ? `连接失败：${value.message}` : '连接失败';
  } finally {
    busyId.value = null;
  }
}

async function remove(config: LlmConfig): Promise<void> {
  if (!window.confirm(`确认删除模型配置「${config.label}」？`)) return;
  busyId.value = config.id;
  try {
    const response = await adminApi.deleteLlmConfig(config.id);
    applyConfigs(response.configs);
    notice.value = '模型配置已删除';
  } catch (value) {
    notice.value = value instanceof Error ? value.message : '删除失败';
  } finally {
    busyId.value = null;
  }
}

function onDragStart(id: string): void {
  dragId.value = id;
}

function onDrop(targetId: string): void {
  const sourceId = dragId.value;
  dragId.value = null;
  dragOverId.value = null;
  if (!sourceId || sourceId === targetId) return;
  const current = [...configs.value];
  const from = current.findIndex((item) => item.id === sourceId);
  const to = current.findIndex((item) => item.id === targetId);
  if (from < 0 || to < 0) return;
  const [moved] = current.splice(from, 1);
  if (!moved) return;
  current.splice(to, 0, moved);
  configs.value = current;
  void adminApi
    .reorderLlmConfigs(current.map((item) => item.id))
    .then((response) => applyConfigs(response.configs))
    .catch((value: unknown) => {
      notice.value = value instanceof Error ? value.message : '排序失败';
      void load();
    });
}

onMounted(() => void load());
</script>

<template>
  <AdminLayout>
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-white">模型配置</h1>
          <p class="mt-1 text-xs text-neutral-500">
            添加多个 OpenAI 兼容模型，按顺序优先使用；可分别用于图片反推与翻译。
          </p>
        </div>
        <button
          type="button"
          class="rounded-xl bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400"
          @click="openAdd"
        >
          + 添加模型
        </button>
      </div>

      <p v-if="notice" class="text-xs text-emerald-300">{{ notice }}</p>
      <p v-if="error" class="text-xs text-rose-300">{{ error }}</p>

      <div v-if="loading" class="h-40 animate-pulse rounded-2xl bg-white/[0.03]" />

      <div v-else-if="configs.length === 0" class="rounded-2xl border border-dashed border-white/10 p-10 text-center">
        <p class="text-sm text-neutral-400">还没有模型配置</p>
        <button type="button" class="mt-3 text-xs text-sky-300 hover:text-sky-200" @click="openAdd">
          添加第一个模型
        </button>
      </div>

      <div v-else class="space-y-3">
        <article
          v-for="config in configs"
          :key="config.id"
          class="rounded-2xl border bg-white/[0.02] p-4 transition-colors"
          :class="dragOverId === config.id ? 'border-sky-400/60' : 'border-white/10'"
          @dragover.prevent="dragOverId = config.id"
          @dragleave="dragOverId = null"
          @drop.prevent="onDrop(config.id)"
        >
          <div class="flex flex-wrap items-start gap-3">
            <span
              class="mt-1 cursor-grab select-none text-neutral-600 hover:text-neutral-300"
              draggable="true"
              title="拖动排序"
              @dragstart="onDragStart(config.id)"
              @dragend="dragId = null; dragOverId = null"
            >≡</span>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-sm font-medium text-neutral-100">{{ config.label }}</h2>
                <span
                  v-if="!config.enabled"
                  class="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-neutral-500"
                >已停用</span>
                <span
                  v-if="config.reverse"
                  class="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] text-emerald-300"
                >图片反推</span>
                <span
                  v-if="config.translate"
                  class="rounded-full bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-300"
                >翻译</span>
                <span
                  v-if="config.reasoningEffort"
                  class="rounded-full bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-300"
                >思考：{{ config.reasoningEffort === 'disabled' ? '已关闭' : config.reasoningEffort }}</span>
                <span class="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-neutral-400">
                  {{ config.maxTokens }} tokens · 温度 {{ config.temperature }}
                </span>
              </div>
              <p class="mt-1 break-all text-xs text-neutral-400">{{ config.model }}</p>
              <p class="mt-1 break-all text-[11px] text-neutral-600">{{ config.baseUrl }}</p>
              <p class="mt-1 text-[11px] text-neutral-600">
                API Key：{{ config.hasKey ? config.apiKeyMasked : '未配置' }}
              </p>
              <p v-if="testMessages[config.id]" class="mt-1 text-[11px] text-neutral-400">
                {{ testMessages[config.id] }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
                :disabled="busyId === config.id"
                @click="toggle(config)"
              >{{ config.enabled ? '停用' : '启用' }}</button>
              <button
                type="button"
                class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
                :disabled="busyId === config.id"
                @click="test(config)"
              >测试</button>
              <button
                type="button"
                class="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white"
                @click="openEdit(config)"
              >编辑</button>
              <button
                type="button"
                class="rounded-lg border border-rose-900/60 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-950/80"
                @click="remove(config)"
              >删除</button>
            </div>
          </div>
        </article>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="modalOpen"
        v-backdrop-close="closeModal"
        class="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      >
        <form
          class="my-auto w-full max-w-xl space-y-4 rounded-2xl border border-white/10 bg-neutral-950 p-5 shadow-2xl"
          @submit.prevent="submit"
        >
          <div class="flex items-center justify-between">
            <h2 class="text-base font-semibold text-white">
              {{ editingId ? '编辑模型配置' : '添加模型配置' }}
            </h2>
            <button type="button" class="text-neutral-500 hover:text-white" @click="closeModal">×</button>
          </div>

          <label class="block space-y-1.5 text-xs text-neutral-400">
            名称
            <input
              v-model="form.label"
              maxlength="50"
              placeholder="例如：翻译专用模型"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
            />
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-400">
            Base URL
            <input
              v-model="form.baseUrl"
              placeholder="https://ark.cn-beijing.volces.com/api/v3"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
            />
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-400">
            模型 ID
            <div class="flex gap-2">
              <input
                v-model="form.model"
                list="llm-model-options"
                placeholder="doubao-seed-2-1-lite-260915"
                class="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
              />
              <button
                type="button"
                class="shrink-0 rounded-xl border border-white/10 px-3 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
                :disabled="loadingModels"
                @click="loadModels"
              >{{ loadingModels ? '拉取中…' : '拉取模型' }}</button>
            </div>
            <datalist id="llm-model-options">
              <option v-for="model in modelOptions" :key="model" :value="model" />
            </datalist>
            <span v-if="modelMessage" class="text-[11px] text-neutral-500">{{ modelMessage }}</span>
          </label>

          <label class="block space-y-1.5 text-xs text-neutral-400">
            API Key
            <input
              v-model="form.apiKey"
              type="password"
              autocomplete="new-password"
              :placeholder="editingId ? '留空则保持原密钥' : '请输入 API Key'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
            />
          </label>

          <label class="flex items-center gap-2 text-sm text-neutral-300">
            <input v-model="form.enabled" type="checkbox" class="accent-sky-400" />
            启用该模型
          </label>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs text-neutral-400">思考强度</span>
              <button
                type="button"
                class="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 hover:text-white disabled:opacity-50"
                :disabled="loadingEfforts"
                @click="loadReasoningEfforts"
              >{{ loadingEfforts ? '获取中…' : '获取能力' }}</button>
            </div>
            <div
              class="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-white/10 bg-neutral-900/80 p-1"
              role="group"
              aria-label="思考强度"
            >
              <button
                type="button"
                class="h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs transition"
                :class="
                  form.reasoningEffort === ''
                    ? 'bg-white/10 text-neutral-200'
                    : 'text-neutral-500 hover:text-neutral-300'
                "
                @click="form.reasoningEffort = ''"
              >
                默认
              </button>
              <button
                v-for="effort in effortOptions"
                :key="effort"
                type="button"
                class="h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs transition"
                :class="
                  form.reasoningEffort === effort
                    ? effort === 'disabled'
                      ? 'bg-amber-500/15 text-amber-200'
                      : 'bg-sky-500/15 text-sky-200'
                    : 'text-neutral-500 hover:text-neutral-300'
                "
                @click="form.reasoningEffort = effort"
              >
                {{ effort === 'disabled' ? 'disabled' : effort }}
              </button>
            </div>
            <p class="text-[11px] text-neutral-500" :class="effortSource === 'remote' ? 'text-emerald-400/80' : ''">
              {{ effortMessage }}
            </p>
            <p class="text-[11px] text-neutral-600">
              disabled 会向火山方舟发送 thinking.type=disabled；其他 OpenAI 兼容接口可能忽略该开关。
            </p>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block space-y-1.5 text-xs text-neutral-400">
              最大 Token
              <input
                v-model.number="form.maxTokens"
                type="number"
                min="1"
                max="32768"
                step="1"
                class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
              />
            </label>
            <label class="block space-y-1.5 text-xs text-neutral-400">
              温度
              <input
                v-model.number="form.temperature"
                type="number"
                min="0"
                max="2"
                step="0.1"
                class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-sky-400/50"
              />
            </label>
          </div>
          <p class="-mt-2 text-[11px] text-neutral-500">
            最大 Token 默认 2000；温度默认 0.2，越低越稳定，越高越发散。
          </p>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-sm text-neutral-300">
              <input v-model="form.reverse" type="checkbox" class="accent-emerald-400" />
              用于图片反推
            </label>
            <label class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-sm text-neutral-300">
              <input v-model="form.translate" type="checkbox" class="accent-sky-400" />
              用于翻译
            </label>
          </div>

          <p v-if="formError" class="text-xs text-rose-300">{{ formError }}</p>

          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="rounded-xl border border-white/10 px-4 py-2 text-sm text-neutral-300" @click="closeModal">
              取消
            </button>
            <button
              type="submit"
              class="rounded-xl bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 disabled:opacity-50"
              :disabled="saving"
            >{{ saving ? '保存中…' : '保存' }}</button>
          </div>
        </form>
      </div>
    </Teleport>
  </AdminLayout>
</template>
