<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import type { AdminSettings } from '../types';

const loading = ref(true);
const saving = ref(false);
const message = ref('');
const masked = ref<string | null>(null);
const aiApiKey = ref('');
const clearAiApiKey = ref(false);
const testing = ref(false);
const testMessage = ref('');
const aiModels = ref<string[]>([]);
const loadingModels = ref(false);
const modelMessage = ref('');
const r2AccessKeyId = ref('');
const r2SecretAccessKey = ref('');
const clearR2Credentials = ref(false);
const r2AccessMasked = ref<string | null>(null);
const r2SecretMasked = ref<string | null>(null);
const localUploadPath = ref('');
const storageTesting = ref(false);
const storageTestMessage = ref('');

const form = reactive({
  siteName: 'Prompt-AI.ART',
  siteDescription: '',
  registrationEnabled: true,
  uploadMb: 20,
  aiProvider: 'none' as 'none' | 'openai-compatible',
  aiBaseUrl: '',
  aiModel: '',
  storageMode: 'local' as 'local' | 'hybrid' | 'cloud',
  deliveryMode: 'site' as 'site' | 'cdn',
  cdnBaseUrl: '',
  r2Endpoint: '',
  r2Bucket: '',
});

function apply(settings: AdminSettings): void {
  form.siteName = settings.siteName;
  form.siteDescription = settings.siteDescription;
  form.registrationEnabled = settings.registrationEnabled;
  form.uploadMb = Math.round(settings.uploadMaxBytes / (1024 * 1024));
  form.aiProvider = settings.aiProvider;
  form.aiBaseUrl = settings.aiBaseUrl ?? '';
  form.aiModel = settings.aiModel ?? '';
  masked.value = settings.aiApiKeyMasked;
  aiApiKey.value = '';
  clearAiApiKey.value = false;
  form.storageMode = settings.storageMode;
  form.deliveryMode = settings.deliveryMode;
  form.cdnBaseUrl = settings.cdnBaseUrl ?? '';
  form.r2Endpoint = settings.r2Endpoint ?? '';
  form.r2Bucket = settings.r2Bucket ?? '';
  r2AccessMasked.value = settings.r2AccessKeyIdMasked;
  r2SecretMasked.value = settings.r2SecretAccessKeyMasked;
  localUploadPath.value = settings.localUploadPath;
  r2AccessKeyId.value = '';
  r2SecretAccessKey.value = '';
  clearR2Credentials.value = false;
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const response = await adminApi.settings();
    apply(response.settings);
  } finally {
    loading.value = false;
  }
}

async function testProvider(): Promise<void> {
  testing.value = true;
  testMessage.value = '';
  try {
    const result = await adminApi.testAi();
    testMessage.value = `连通成功 · ${result.model} · ${result.latencyMs}ms`;
  } catch (errorValue) {
    const detail = errorValue instanceof Error ? errorValue.message : '';
    testMessage.value = detail ? `连通失败：${detail}` : '连通失败，请检查 Base URL、模型与 Key';
  } finally {
    testing.value = false;
  }
}

async function loadModels(): Promise<void> {
  const baseUrl = form.aiBaseUrl.trim();
  if (!baseUrl) {
    modelMessage.value = '请先填写 Base URL';
    return;
  }

  loadingModels.value = true;
  modelMessage.value = '';
  try {
    const result = await adminApi.aiModels({
      baseUrl,
      ...(aiApiKey.value.trim() ? { apiKey: aiApiKey.value.trim() } : {}),
    });
    aiModels.value = result.models;
    modelMessage.value = `已获取 ${result.count} 个模型`;
  } catch {
    modelMessage.value = '获取失败，请检查 Base URL 和 API Key，或手动填写模型';
  } finally {
    loadingModels.value = false;
  }
}

async function testStorage(): Promise<void> {
  storageTesting.value = true;
  storageTestMessage.value = '';
  try {
    const result = await adminApi.testR2();
    storageTestMessage.value = `连接成功 · ${result.bucket} · ${result.latencyMs}ms`;
  } catch {
    storageTestMessage.value = '连接失败，请检查 Endpoint、Bucket 和密钥';
  } finally {
    storageTesting.value = false;
  }
}

async function save(): Promise<void> {
  saving.value = true;
  message.value = '';
  try {
    const response = await adminApi.updateSettings({
      siteName: form.siteName,
      siteDescription: form.siteDescription,
      registrationEnabled: form.registrationEnabled,
      uploadMaxBytes: Math.max(1, Math.min(20, Number(form.uploadMb))) * 1024 * 1024,
      aiProvider: form.aiProvider,
      aiBaseUrl: form.aiBaseUrl.trim() || null,
      aiModel: form.aiModel.trim() || null,
      storageMode: form.storageMode,
      deliveryMode: form.deliveryMode,
      cdnBaseUrl: form.cdnBaseUrl.trim() || null,
      r2Endpoint: form.r2Endpoint.trim() || null,
      r2Bucket: form.r2Bucket.trim() || null,
      ...(aiApiKey.value ? { aiApiKey: aiApiKey.value } : {}),
      ...(r2AccessKeyId.value ? { r2AccessKeyId: r2AccessKeyId.value } : {}),
      ...(r2SecretAccessKey.value ? { r2SecretAccessKey: r2SecretAccessKey.value } : {}),
      clearAiApiKey: clearAiApiKey.value,
      clearR2Credentials: clearR2Credentials.value,
    });
    apply(response.settings);
    message.value = '设置已保存';
  } catch {
    message.value = '保存失败';
  } finally {
    saving.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <AdminLayout>
    <div v-if="loading" class="h-64 animate-pulse rounded-2xl bg-white/[0.03]" />

    <div v-else class="space-y-5">
      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm text-neutral-200">站点</h2>
        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <label class="space-y-1.5 text-xs text-neutral-500">
            站点名称
            <input
              v-model="form.siteName"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            站点描述
            <textarea
              v-model="form.siteDescription"
              rows="2"
              class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <label class="flex items-center gap-2 text-sm text-neutral-300">
            <input v-model="form.registrationEnabled" type="checkbox" class="accent-sky-400" />
            开放注册
          </label>
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm text-neutral-200">AI 供应商</h2>
        <p class="mt-1 text-xs text-neutral-500">用于反推提示词/翻译；密钥加密存储，永不回显。</p>

        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <label class="space-y-1.5 text-xs text-neutral-500">
            供应商
            <select
              v-model="form.aiProvider"
              class="w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300"
            >
              <option value="none">未启用</option>
              <option value="openai-compatible">OpenAI 兼容</option>
            </select>
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            模型
            <div class="flex gap-2">
              <input
                v-model="form.aiModel"
                list="ai-model-options"
                placeholder="gpt-4o-mini"
                class="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
              />
              <button
                type="button"
                class="shrink-0 rounded-xl border border-white/10 px-3 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
                :disabled="loadingModels || !form.aiBaseUrl.trim()"
                @click="loadModels"
              >
                {{ loadingModels ? '拉取中…' : '拉取模型' }}
              </button>
            </div>
            <span v-if="modelMessage" class="text-[11px] text-neutral-500">{{ modelMessage }}</span>
            <span class="text-[11px] leading-5 text-neutral-600">
              请使用服务商返回的完整模型 ID（通常含版本号），例如 <code>doubao-seed-2-1-lite-260915</code>。
            </span>
            <datalist id="ai-model-options">
              <option v-for="model in aiModels" :key="model" :value="model" />
            </datalist>
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            Base URL
            <input
              v-model="form.aiBaseUrl"
              placeholder="https://api.openai.com/v1"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            API Key
            <input
              v-model="aiApiKey"
              type="password"
              autocomplete="new-password"
              :placeholder="masked ?? '未设置'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="flex items-end gap-2 pb-2 text-xs text-neutral-400">
            <input v-model="clearAiApiKey" type="checkbox" class="accent-rose-400" />
            清除已保存密钥
          </label>
          <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button
              type="button"
              class="rounded-xl border border-white/10 px-4 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
              :disabled="testing"
              @click="testProvider"
            >
              {{ testing ? '测试中…' : '测试连通' }}
            </button>
            <span v-if="testMessage" class="text-xs text-neutral-400">{{ testMessage }}</span>
          </div>
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm text-neutral-200">媒体存储</h2>
        <p class="mt-1 text-xs text-neutral-500">
          上传先写本地，云端异步上传。CDN 仅对已完成云端上传的图片生效，其余自动回退站点地址。
        </p>

        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <label class="space-y-1.5 text-xs text-neutral-500">
            存储模式
            <select
              v-model="form.storageMode"
              class="w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300"
            >
              <option value="local">仅本地</option>
              <option value="hybrid">本地 + 云端</option>
              <option value="cloud">云端</option>
            </select>
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            图片请求方式
            <select
              v-model="form.deliveryMode"
              class="w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300"
            >
              <option value="site">站点地址</option>
              <option value="cdn">云端 CDN</option>
            </select>
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            上传上限（MB）
            <input
              v-model.number="form.uploadMb"
              type="number"
              min="1"
              max="20"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <p class="self-end pb-2 text-xs text-neutral-600">
            单张图片最大 20 MB。
          </p>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            本地存储路径（只读，由部署配置决定）
            <input
              :value="localUploadPath"
              readonly
              class="w-full rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5 text-sm text-neutral-500"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            CDN 请求前缀
            <input
              v-model="form.cdnBaseUrl"
              placeholder="https://cdn.example.com"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            R2 Endpoint
            <input
              v-model="form.r2Endpoint"
              placeholder="https://<account>.r2.cloudflarestorage.com"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            R2 Bucket
            <input
              v-model="form.r2Bucket"
              placeholder="prompt-ai-art"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            Access Key ID
            <input
              v-model="r2AccessKeyId"
              type="password"
              autocomplete="new-password"
              :placeholder="r2AccessMasked ?? '未设置'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            Secret Access Key
            <input
              v-model="r2SecretAccessKey"
              type="password"
              autocomplete="new-password"
              :placeholder="r2SecretMasked ?? '未设置'"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
          </label>
          <label class="flex items-end gap-2 pb-2 text-xs text-neutral-400">
            <input v-model="clearR2Credentials" type="checkbox" class="accent-rose-400" />
            清除已保存的 R2 密钥
          </label>
          <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button
              type="button"
              class="rounded-xl border border-white/10 px-4 py-2 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
              :disabled="storageTesting"
              @click="testStorage"
            >
              {{ storageTesting ? '测试中…' : '测试 R2 连接' }}
            </button>
            <span v-if="storageTestMessage" class="text-xs text-neutral-400">{{ storageTestMessage }}</span>
            <span class="text-xs text-neutral-600">测试使用已保存的配置</span>
          </div>
        </div>
      </section>

      <div class="flex items-center gap-3">
        <button
          type="button"
          class="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
          :disabled="saving"
          @click="save"
        >
          {{ saving ? '保存中…' : '保存设置' }}
        </button>
        <p v-if="message" class="text-xs text-neutral-400">{{ message }}</p>
      </div>
    </div>
  </AdminLayout>
</template>
