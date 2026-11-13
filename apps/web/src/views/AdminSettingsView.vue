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
const promptTab = ref<'reverse' | 'translate'>('reverse');

const form = reactive({
  siteName: 'Prompt-AI.ART',
  siteDescription: '',
  registrationEnabled: true,
  uploadMb: 20,
  aiProvider: 'none' as 'none' | 'openai-compatible',
  aiBaseUrl: '',
  aiModel: '',
  reversePrompt: '',
  translationPrompt: '',
});

function apply(settings: AdminSettings): void {
  form.siteName = settings.siteName;
  form.siteDescription = settings.siteDescription;
  form.registrationEnabled = settings.registrationEnabled;
  form.uploadMb = Math.round(settings.uploadMaxBytes / (1024 * 1024));
  form.aiProvider = settings.aiProvider;
  form.aiBaseUrl = settings.aiBaseUrl ?? '';
  form.aiModel = settings.aiModel ?? '';
  form.reversePrompt = settings.reversePrompt ?? '';
  form.translationPrompt = settings.translationPrompt ?? '';
  masked.value = settings.aiApiKeyMasked;
  aiApiKey.value = '';
  clearAiApiKey.value = false;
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
  } catch {
    testMessage.value = '连通失败，请检查 Base URL、模型与 Key';
  } finally {
    testing.value = false;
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
      reversePrompt: form.reversePrompt.trim() || null,
      translationPrompt: form.translationPrompt.trim() || null,
      ...(aiApiKey.value ? { aiApiKey: aiApiKey.value } : {}),
      clearAiApiKey: clearAiApiKey.value,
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
      <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="space-y-5">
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
            <input
              v-model="form.aiModel"
              placeholder="gpt-4o-mini"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
            />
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
        </div>

        <aside class="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div class="flex items-center gap-1 rounded-xl border border-white/10 bg-neutral-900/70 p-1">
              <button
                type="button"
                class="h-8 flex-1 rounded-lg text-xs transition"
                :class="promptTab === 'reverse' ? 'bg-sky-400/10 text-sky-100' : 'text-neutral-500 hover:text-neutral-300'"
                @click="promptTab = 'reverse'"
              >
                反推提示词
              </button>
              <button
                type="button"
                class="h-8 flex-1 rounded-lg text-xs transition"
                :class="promptTab === 'translate' ? 'bg-sky-400/10 text-sky-100' : 'text-neutral-500 hover:text-neutral-300'"
                @click="promptTab = 'translate'"
              >
                翻译提示词
              </button>
            </div>

            <div v-show="promptTab === 'reverse'" class="mt-4">
              <label class="space-y-1.5 text-xs text-neutral-500">
                反推提示词
                <textarea
                  v-model="form.reversePrompt"
                  rows="12"
                  placeholder="留空使用系统默认反推提示词"
                  class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
                />
              </label>
              <p class="mt-2 text-[11px] leading-5 text-neutral-600">
                用于图片反推；留空时使用内置默认提示词。
              </p>
            </div>

            <div v-show="promptTab === 'translate'" class="mt-4">
              <label class="space-y-1.5 text-xs text-neutral-500">
                翻译提示词
                <textarea
                  v-model="form.translationPrompt"
                  rows="12"
                  placeholder="留空使用系统默认翻译提示词"
                  class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm leading-6 text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
                />
              </label>
              <p class="mt-2 text-[11px] leading-5 text-neutral-600">
                用于中英文互译；留空时使用内置翻译指令。
              </p>
            </div>
          </section>
        </aside>
      </div>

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
