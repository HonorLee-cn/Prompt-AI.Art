import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../lib/api';
import type { User } from '../types';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const initialized = ref(false);
  const isAdmin = computed(() => user.value?.role === 'admin');

  async function init(): Promise<void> {
    if (initialized.value) return;
    initialized.value = true;
    try {
      const me = await api.getMe();
      user.value = me.user;
    } catch {
      user.value = null;
    }
  }

  async function login(identifier: string, password: string): Promise<void> {
    const response = await api.login(identifier, password);
    user.value = response.user;
  }

  async function register(input: {
    username: string;
    email: string;
    password: string;
    nickname?: string;
  }): Promise<void> {
    const response = await api.register(input);
    user.value = response.user;
  }

  async function logout(): Promise<void> {
    await api.logout();
    user.value = null;
  }

  async function setNsfw(value: boolean): Promise<void> {
    const response = await api.updateMe({ nsfwPref: value });
    user.value = response.user;
  }

  return { user, initialized, isAdmin, init, login, register, logout, setNsfw };
});
