import { defineStore } from 'pinia';
import { ref } from 'vue';
import { adminApi } from '../lib/api';
import type { AdminStats } from '../types';

export const useAdminStore = defineStore('admin', () => {
  const stats = ref<AdminStats>({
    pending: 0,
    openReports: 0,
    createdToday: 0,
    public: 0,
  });

  async function refresh(): Promise<void> {
    try {
      stats.value = await adminApi.stats();
    } catch {
      // Layout renders a permission/error state separately.
    }
  }

  return { stats, refresh };
});
