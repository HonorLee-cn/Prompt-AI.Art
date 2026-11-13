<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import type { AdminUser } from '../types';

const auth = useAuthStore();
const q = ref('');
const status = ref('');
const users = ref<AdminUser[]>([]);
const loading = ref(false);
const message = ref('');
let timer: number | undefined;

async function load(): Promise<void> {
  loading.value = true;
  try {
    users.value = (
      await adminApi.users({
        q: q.value || undefined,
        status: status.value || undefined,
        limit: 100,
      })
    ).data;
  } finally {
    loading.value = false;
  }
}

async function suspend(user: AdminUser): Promise<void> {
  if (!window.confirm(`封禁用户 ${user.username}？其会话会立即失效。`)) return;
  try {
    await adminApi.suspendUser(user.id);
    message.value = '已封禁';
    await load();
  } catch {
    message.value = '操作失败';
  }
}

async function activate(user: AdminUser): Promise<void> {
  try {
    await adminApi.activateUser(user.id);
    message.value = '已解封';
    await load();
  } catch {
    message.value = '操作失败';
  }
}

async function remove(user: AdminUser): Promise<void> {
  if (!window.confirm(`删除用户 ${user.username}？其公开内容会一并下架。`)) return;
  try {
    await adminApi.deleteUser(user.id);
    message.value = '已删除';
    await load();
  } catch {
    message.value = '操作失败';
  }
}

onMounted(() => void load());

watch(q, () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void load(), 300);
});

watch(status, () => void load());

onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <AdminLayout>
    <div class="flex flex-col gap-3 sm:flex-row">
      <input
        v-model="q"
        type="search"
        placeholder="搜索用户名 / 邮箱 / 昵称…"
        class="flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
      />
      <select
        v-model="status"
        class="rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300"
      >
        <option value="">全部状态</option>
        <option value="active">正常</option>
        <option value="suspended">已封禁</option>
        <option value="deleted">已删除</option>
      </select>
    </div>

    <p v-if="message" class="mt-3 text-xs text-neutral-400">{{ message }}</p>

    <div class="mt-4 overflow-x-auto rounded-2xl border border-white/10">
      <table class="w-full min-w-[48rem] text-left text-sm">
        <thead class="bg-white/[0.03] text-xs text-neutral-500">
          <tr>
            <th class="px-4 py-3">用户</th>
            <th class="px-4 py-3">角色</th>
            <th class="px-4 py-3">状态</th>
            <th class="px-4 py-3">收录</th>
            <th class="px-4 py-3">最后登录</th>
            <th class="px-4 py-3 text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in users" :key="user.id" class="border-t border-white/5">
            <td class="px-4 py-3">
              <div class="flex items-center gap-2">
                <img
                  v-if="user.avatarUrl"
                  :src="user.avatarUrl"
                  alt=""
                  class="h-7 w-7 rounded-full object-cover"
                />
                <div
                  v-else
                  class="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-xs text-neutral-400"
                >
                  {{ user.username.slice(0, 1).toUpperCase() }}
                </div>
                <div class="min-w-0">
                  <p class="truncate text-neutral-200">
                    {{ user.nickname || user.username }}
                    <span v-if="user.id === auth.user?.id" class="text-[10px] text-sky-300"
                      >（我）</span
                    >
                  </p>
                  <p class="truncate text-xs text-neutral-500">{{ user.email }}</p>
                </div>
              </div>
            </td>
            <td class="px-4 py-3 text-xs text-neutral-500">{{ user.role }}</td>
            <td class="px-4 py-3">
              <span
                class="rounded-full px-2 py-0.5 text-[10px]"
                :class="
                  user.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : 'bg-rose-500/15 text-rose-200'
                "
              >
                {{
                  user.status === 'active' ? '正常' : user.status === 'suspended' ? '封禁' : '删除'
                }}
              </span>
            </td>
            <td class="px-4 py-3 text-neutral-400">{{ user.promptCount }}</td>
            <td class="px-4 py-3 text-xs text-neutral-500">
              {{ user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : '—' }}
            </td>
            <td class="px-4 py-3 text-right text-xs">
              <button
                v-if="user.role === 'user' && user.status === 'active'"
                type="button"
                class="text-rose-300 hover:text-rose-200"
                @click="suspend(user)"
              >
                封禁
              </button>
              <button
                v-if="user.role === 'user' && user.status === 'suspended'"
                type="button"
                class="text-emerald-300 hover:text-emerald-200"
                @click="activate(user)"
              >
                解封
              </button>
              <button
                v-if="user.role === 'user' && user.status !== 'deleted'"
                type="button"
                class="ml-3 text-neutral-500 hover:text-rose-200"
                @click="remove(user)"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="loading" class="p-4 text-xs text-neutral-500">加载中…</p>
      <p v-else-if="users.length === 0" class="p-8 text-center text-sm text-neutral-500">
        没有匹配用户
      </p>
    </div>
  </AdminLayout>
</template>
