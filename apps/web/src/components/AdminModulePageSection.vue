<script setup lang="ts">
import { ref } from 'vue';
import { adminApi } from '../lib/api';

export interface ModulePageForm {
  downloadUrl: string;
  version: string;
  githubUrl: string;
  descriptionZh: string;
  descriptionEn: string;
  previewImageKeys: string[];
  previewImages: string[];
}

const props = defineProps<{
  title: string;
  module: 'chrome' | 'comfyui';
}>();

const model = defineModel<ModulePageForm>({ required: true });

const uploadBusy = ref(false);
const uploadError = ref('');

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  uploadBusy.value = true;
  uploadError.value = '';
  try {
    const result = await adminApi.uploadModulePreview(props.module, file);
    if (!model.value.previewImageKeys.includes(result.key)) {
      model.value.previewImageKeys.push(result.key);
      model.value.previewImages.push(result.url);
    }
  } catch {
    uploadError.value = '上传失败';
  } finally {
    uploadBusy.value = false;
  }
}

async function removePreview(key: string, index: number): Promise<void> {
  try {
    await adminApi.deleteModulePreview(props.module, key);
    model.value.previewImageKeys.splice(index, 1);
    model.value.previewImages.splice(index, 1);
  } catch {
    uploadError.value = '删除失败';
  }
}
</script>

<template>
  <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
    <h2 class="text-sm text-neutral-200">{{ title }}</h2>
  <p class="mt-1 text-xs text-neutral-500">
    下载与 GitHub 链接、中英文说明（支持 Markdown）与预览图（仅存本地上传目录，不走 R2）。
  </p>

    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
        下载链接（CRX / ZIP）
        <input
          v-model="model.downloadUrl"
          type="text"
          inputmode="url"
          placeholder="https://..."
          class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
      </label>
      <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
        版本号（显示在下载按钮）
        <input
          v-model="model.version"
          type="text"
          maxlength="40"
          placeholder="例如：v1.2.0"
          class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
      </label>
      <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
        GitHub 仓库
        <input
          v-model="model.githubUrl"
          type="text"
          inputmode="url"
          placeholder="https://github.com/..."
          class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
        />
      </label>
      <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
        说明（中文）
        <textarea
          v-model="model.descriptionZh"
          rows="4"
          class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
        />
      </label>
      <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
        说明（English）
        <textarea
          v-model="model.descriptionEn"
          rows="4"
          class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
        />
      </label>
    </div>

    <div class="mt-5">
      <p class="text-xs text-neutral-500">预览图</p>
      <ul v-if="model.previewImages.length" class="mt-3 grid gap-3 sm:grid-cols-2">
        <li
          v-for="(src, index) in model.previewImages"
          :key="model.previewImageKeys[index] ?? src"
          class="relative overflow-hidden rounded-xl border border-white/10 bg-black/30"
        >
          <img :src="src" alt="" class="max-h-48 w-full object-contain" />
          <button
            type="button"
            class="absolute right-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-[10px] text-rose-200 hover:bg-black"
            @click="removePreview(model.previewImageKeys[index]!, index)"
          >
            移除
          </button>
        </li>
      </ul>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <label
          class="cursor-pointer rounded-xl border border-dashed border-white/15 px-4 py-2 text-xs text-neutral-400 transition hover:border-sky-400/40 hover:text-neutral-200"
        >
          <input type="file" accept="image/*" class="hidden" :disabled="uploadBusy" @change="onFileChange" />
          {{ uploadBusy ? '上传中…' : '上传预览图' }}
        </label>
        <span v-if="uploadError" class="text-xs text-rose-300">{{ uploadError }}</span>
      </div>
    </div>
  </section>
</template>