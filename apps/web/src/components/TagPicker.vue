<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Tag } from '../types';
import { localizedTagName, tagSearchText } from '../lib/tagLabel';

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    available?: Tag[];
    max?: number;
  }>(),
  {
    available: () => [],
    max: 10,
  },
);

const emit = defineEmits<{ 'update:modelValue': [string[]] }>();
const { t, locale } = useI18n();
const filter = ref('');
const draft = ref('');

const options = computed(() => {
  const map = new Map<string, Tag>();
  for (const tag of props.available) map.set(tag.nameZh, tag);
  for (const name of props.modelValue) {
    if (map.has(name)) continue;
    map.set(name, {
      id: `new:${name}`,
      slug: name,
      nameZh: name,
      nameEn: null,
      category: null,
      status: 'active',
      usageCount: 0,
    });
  }
  return [...map.values()].sort((a, b) =>
    localizedTagName(a, locale.value).localeCompare(localizedTagName(b, locale.value), locale.value),
  );
});

const filtered = computed(() => {
  const query = filter.value.trim().toLowerCase();
  if (!query) return options.value;
  return options.value.filter((tag) => tagSearchText(tag).includes(query));
});

function update(next: string[]): void {
  emit('update:modelValue', [...new Set(next)].slice(0, props.max));
}

function displayName(name: string): string {
  const tag = options.value.find((item) => item.nameZh === name);
  return tag ? localizedTagName(tag, locale.value) : name;
}

function toggle(name: string): void {
  if (props.modelValue.includes(name)) {
    update(props.modelValue.filter((item) => item !== name));
  } else if (props.modelValue.length < props.max) {
    update([...props.modelValue, name]);
  }
}

function add(): void {
  const name = draft.value.trim().replace(/^#/, '');
  if (!name) return;
  if (!props.modelValue.includes(name) && props.modelValue.length < props.max) {
    update([...props.modelValue, name]);
  }
  draft.value = '';
}

function selectAll(): void {
  update([...props.modelValue, ...options.value.map((tag) => tag.nameZh)]);
}

function invert(): void {
  const next = new Set(props.modelValue);
  for (const tag of filtered.value) {
    if (next.has(tag.nameZh)) next.delete(tag.nameZh);
    else next.add(tag.nameZh);
  }
  update([...next]);
}

function clear(): void {
  update([]);
}
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
    <div class="flex flex-wrap items-center gap-1.5 border-b border-white/5 p-2">
      <span
        v-for="name in modelValue"
        :key="name"
        class="inline-flex items-center gap-1 rounded-full border border-sky-400/20 bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-100"
      >
        #{{ displayName(name) }}
        <button type="button" class="text-sky-300/70 hover:text-white" @click="toggle(name)">×</button>
      </span>
      <input
        v-model="draft"
        class="min-w-[9rem] flex-1 bg-transparent px-1 py-1 text-sm text-neutral-200 outline-none placeholder:text-neutral-600"
        :placeholder="t('tagPicker.placeholder')"
        @keydown.enter.prevent="add"
      />
      <span class="text-[10px] text-neutral-600">{{ modelValue.length }}/{{ max }}</span>
    </div>

    <div class="flex flex-wrap items-center gap-2 border-b border-white/5 px-2 py-1.5">
      <input
        v-model="filter"
        class="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-xs text-neutral-300 outline-none placeholder:text-neutral-600"
        :placeholder="t('tagPicker.filter')"
      />
      <button type="button" class="text-[11px] text-neutral-400 hover:text-white" @click="selectAll">
        {{ t('tagPicker.all') }}
      </button>
      <button type="button" class="text-[11px] text-neutral-400 hover:text-white" @click="invert">
        {{ t('tagPicker.invert') }}
      </button>
      <button type="button" class="text-[11px] text-neutral-500 hover:text-rose-300" @click="clear">
        {{ t('tagPicker.clear') }}
      </button>
    </div>

    <div class="max-h-36 overflow-y-auto p-2">
      <div v-if="filtered.length === 0" class="px-1 py-2 text-xs text-neutral-600">
        {{ t('tagPicker.empty') }}
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="tag in filtered"
          :key="tag.id"
          type="button"
          class="rounded-full border px-2.5 py-1 text-[11px] transition"
          :class="
            modelValue.includes(tag.nameZh)
              ? 'border-sky-400/30 bg-sky-400/10 text-sky-100'
              : 'border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-200'
          "
          @click="toggle(tag.nameZh)"
        >
          #{{ localizedTagName(tag, locale) }}
        </button>
      </div>
    </div>
  </div>
</template>
