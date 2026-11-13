import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../lib/api';
import type { User } from '../types';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const initialized = ref(false);
  const isAdmin = computed(() => user.value?.role === 'admin');
  const features = ref({ translate: false });
  let initPromise: Promise<void> | null = null;

  async function init(): Promise<void> {
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        const me = await api.getMe();
        user.value = me.user;
        features.value = me.features ?? { translate: false };
      } catch {
        user.value = null;
      } finally {
        initialized.value = true;
      }
    })();

    return initPromise;
  }

  async function login(identifier: string, password: string): Promise<void> {
    const response = await api.login(identifier, password);
    user.value = response.user;
    features.value = response.features ?? { translate: false };
  }

  async function register(input: {
    username: string;
    email: string;
    password: string;
    nickname?: string;
  }): Promise<void> {
    const response = await api.register(input);
    user.value = response.user;
    features.value = response.features ?? { translate: false };
  }

  async function logout(): Promise<void> {
    await api.logout();
    user.value = null;
  }

  async function setNsfw(value: boolean): Promise<void> {
    const response = await api.updateMe({ nsfwPref: value });
    user.value = response.user;
  }

  async function updateProfile(input: Parameters<typeof api.updateMe>[0]): Promise<void> {
    const response = await api.updateMe(input);
    user.value = response.user;
  }

  async function refresh(): Promise<void> {
    const me = await api.getMe();
    user.value = me.user;
    features.value = me.features ?? { translate: false };
  }

  return {
    user,
    initialized,
    isAdmin,
    features,
    init,
    login,
    register,
    logout,
    setNsfw,
    updateProfile,
    refresh,
  };
});
