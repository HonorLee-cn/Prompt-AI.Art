<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import AdminLayout from '../components/AdminLayout.vue';
import { adminApi, ApiError } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import type { AdminUser } from '../types';

const auth = useAuthStore();
const q = ref('');
const status = ref('');
const users = ref<AdminUser[]>([]);
const loading = ref(false);
const message = ref('');
let timer: number | undefined;

const editorOpen = ref(false);
const editingUser = ref<AdminUser | null>(null);
const saving = ref(false);
const formError = ref('');
const form = reactive({
  username: '',
  email: '',
  nickname: '',
  password: '',
  role: 'user' as 'user' | 'admin',
});

function roleLabel(role: string): string {
  return role === 'admin' ? '管理员' : '用户';
}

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

function openCreate(): void {
  editingUser.value = null;
  formError.value = '';
  Object.assign(form, {
    username: '',
    email: '',
    nickname: '',
    password: '',
    role: 'user',
  });
  editorOpen.value = true;
}

function openEdit(user: AdminUser): void {
  editingUser.value = user;
  formError.value = '';
  Object.assign(form, {
    username: user.username,
    email: user.email,
    nickname: user.nickname ?? '',
    password: '',
    role: user.role === 'admin' ? 'admin' : 'user',
  });
  editorOpen.value = true;
}

function closeEditor(): void {
  if (saving.value) return;
  editorOpen.value = false;
}

async function saveUser(): Promise<void> {
  formError.value = '';
  if (!form.username.trim() || !form.email.trim()) {
    formError.value = '用户名和邮箱不能为空';
    return;
  }
  if (!editingUser.value && !form.password) {
    formError.value = '请设置初始密码';
    return;
  }
  if (form.password && (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))) {
    formError.value = '密码至少 8 位，并包含字母和数字';
    return;
  }

  saving.value = true;
  try {
    if (editingUser.value) {
      await adminApi.updateUser(editingUser.value.id, {
        email: form.email.trim(),
        nickname: form.nickname.trim() || null,
        role: form.role,
        ...(form.password ? { password: form.password } : {}),
      });
      message.value = `已更新用户 ${form.username}`;
    } else {
      await adminApi.createUser({
        username: form.username.trim(),
        email: form.email.trim(),
        nickname: form.nickname.trim() || null,
        password: form.password,
        role: form.role,
      });
      message.value = `已创建用户 ${form.username}`;
    }
    editorOpen.value = false;
    await load();
  } catch (error) {
    formError.value = error instanceof ApiError ? error.message : '保存失败';
  } finally {
    saving.value = false;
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
        class="h-[42px] flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
      />
      <select
        v-model="status"
        class="h-[42px] rounded-xl border border-white/10 bg-neutral-900 px-3 text-sm text-neutral-300"
      >
        <option value="">全部状态</option>
        <option value="active">正常</option>
        <option value="suspended">已封禁</option>
        <option value="deleted">已删除</option>
      </select>
      <button
        type="button"
        class="h-[42px] whitespace-nowrap rounded-xl bg-sky-500 px-5 text-sm font-medium text-neutral-950 transition hover:bg-sky-400"
        @click="openCreate"
      >
        新增用户
      </button>
    </div>

    <p v-if="message" class="mt-3 text-xs text-neutral-400">{{ message }}</p>

    <div class="mt-4 overflow-x-auto rounded-2xl border border-white/10">
      <table class="w-full min-w-[48rem] text-left text-sm">
        <thead class="bg-white/[0.03] text-xs text-neutral-500">
          <tr>
            <th class="px-4 py-3">用户</th>
            <th class="px-4 py-3">权限</th>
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
            <td class="px-4 py-3">
              <span
                class="rounded-full px-2 py-0.5 text-[10px]"
                :class="
                  user.role === 'admin'
                    ? 'bg-sky-500/15 text-sky-200'
                    : 'bg-white/5 text-neutral-400'
                "
              >
                {{ roleLabel(user.role) }}
              </span>
            </td>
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
                type="button"
                class="text-sky-300 hover:text-sky-200"
                @click="openEdit(user)"
              >
                编辑
              </button>
              <button
                v-if="user.role === 'user' && user.status === 'active'"
                type="button"
                class="ml-3 text-rose-300 hover:text-rose-200"
                @click="suspend(user)"
              >
                封禁
              </button>
              <button
                v-if="user.role === 'user' && user.status === 'suspended'"
                type="button"
                class="ml-3 text-emerald-300 hover:text-emerald-200"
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

    <Teleport to="body">
      <div
        v-if="editorOpen"
        v-backdrop-close="closeEditor"
        class="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      >
        <div class="w-full max-w-lg rounded-2xl border border-white/10 bg-[#101010] p-5 shadow-2xl">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-base font-medium text-neutral-100">
                {{ editingUser ? '编辑用户' : '新增用户' }}
              </h2>
              <p class="mt-1 text-xs text-neutral-500">
                {{ editingUser ? '修改账号资料与后台权限' : '手动创建一个可登录账号' }}
              </p>
            </div>
            <button
              type="button"
              class="text-neutral-500 transition hover:text-neutral-200"
              aria-label="关闭"
              @click="closeEditor"
            >
              ✕
            </button>
          </div>

          <form class="mt-5 space-y-4" @submit.prevent="saveUser">
            <label class="block text-xs text-neutral-400">
              用户名
              <input
                v-model="form.username"
                :disabled="Boolean(editingUser)"
                class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-700 focus:border-sky-400/50 disabled:opacity-50"
                placeholder="3-32 位字母、数字、下划线"
              />
            </label>
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="block text-xs text-neutral-400">
                邮箱
                <input
                  v-model="form.email"
                  type="email"
                  class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-700 focus:border-sky-400/50"
                  placeholder="name@example.com"
                />
              </label>
              <label class="block text-xs text-neutral-400">
                昵称
                <input
                  v-model="form.nickname"
                  class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-700 focus:border-sky-400/50"
                  placeholder="可选"
                />
              </label>
            </div>
            <label class="block text-xs text-neutral-400">
              {{ editingUser ? '重置密码（留空不修改）' : '初始密码' }}
              <input
                v-model="form.password"
                type="password"
                autocomplete="new-password"
                class="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-neutral-200 outline-none placeholder:text-neutral-700 focus:border-sky-400/50"
                placeholder="至少 8 位，包含字母和数字"
              />
            </label>
            <label class="block text-xs text-neutral-400">
              权限
              <select
                v-model="form.role"
                :disabled="editingUser?.id === auth.user?.id"
                class="mt-1 w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-neutral-200 outline-none focus:border-sky-400/50 disabled:opacity-50"
              >
                <option value="user">普通用户</option>
                <option value="admin">管理员（拥有全部后台权限）</option>
              </select>
            </label>
            <p v-if="editingUser?.id === auth.user?.id" class="text-[11px] text-neutral-500">
              不能修改自己的管理员权限。
            </p>
            <p v-if="formError" class="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {{ formError }}
            </p>
            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                class="rounded-full border border-white/10 px-4 py-2 text-xs text-neutral-400"
                @click="closeEditor"
              >
                取消
              </button>
              <button
                type="submit"
                class="rounded-full bg-sky-500 px-5 py-2 text-xs font-medium text-neutral-950 disabled:opacity-50"
                :disabled="saving"
              >
                {{ saving ? '保存中…' : '保存' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </AdminLayout>
</template>
