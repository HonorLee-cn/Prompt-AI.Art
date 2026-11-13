<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import MeLayout from '../components/MeLayout.vue';
import { api } from '../lib/api';
import { switchLocalePath } from '../router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const profile = reactive({
  nickname: '',
  website: '',
  bio: '',
  locale: 'zh-CN',
  nsfwPref: false,
});

const password = reactive({ current: '', next: '' });
const savingProfile = ref(false);
const savingPassword = ref(false);
const uploadingAvatar = ref(false);
const verificationSent = ref(false);
const avatarInput = ref<HTMLInputElement | null>(null);

const deletionDate = computed(() => {
  if (!auth.user?.deletionRequestedAt) return null;
  const date = new Date(auth.user.deletionRequestedAt);
  date.setDate(date.getDate() + 7);
  return date.toLocaleDateString();
});

watch(
  () => auth.user,
  (user) => {
    if (!user) return;
    profile.nickname = user.nickname ?? '';
    profile.website = user.website ?? '';
    profile.bio = user.bio ?? '';
    profile.locale = user.locale;
    profile.nsfwPref = user.nsfwPref;
  },
  { immediate: true },
);

async function saveProfile(): Promise<void> {
  savingProfile.value = true;
  try {
    await auth.updateProfile({
      nickname: profile.nickname.trim() || null,
      website: profile.website.trim() || null,
      bio: profile.bio.trim() || null,
      locale: profile.locale,
      nsfwPref: profile.nsfwPref,
    });
    toast.push(t('me.saved'));

    if (profile.locale !== locale.value) {
      await router.push(switchLocalePath(route.path, profile.locale === 'en' ? 'en' : 'zh-CN'));
    }
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    savingProfile.value = false;
  }
}

async function onAvatar(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  uploadingAvatar.value = true;
  try {
    const media = await api.uploadMedia(file);
    await auth.updateProfile({ avatarMediaId: media.id });
    toast.push(t('me.saved'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    uploadingAvatar.value = false;
  }
}

async function changePassword(): Promise<void> {
  savingPassword.value = true;
  try {
    await api.changePassword(password.current, password.next);
    password.current = '';
    password.next = '';
    toast.push(t('me.passwordChanged'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  } finally {
    savingPassword.value = false;
  }
}

async function sendVerification(): Promise<void> {
  try {
    await api.requestEmailVerification();
    verificationSent.value = true;
    toast.push(t('me.verificationSent'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function exportData(): Promise<void> {
  try {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'prompt-ai-art-export.json';
    link.click();
    URL.revokeObjectURL(url);
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function requestDeletion(): Promise<void> {
  if (!window.confirm(t('me.deleteAccountConfirm'))) return;

  try {
    await api.requestDeletion();
    await auth.refresh();
    toast.push(t('me.deletionPending'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}

async function cancelDeletion(): Promise<void> {
  try {
    await api.cancelDeletion();
    await auth.refresh();
    toast.push(t('me.cancelDeletion'));
  } catch {
    toast.push(t('auth.genericError'), 'error');
  }
}
</script>

<template>
  <MeLayout>
    <header>
      <h1 class="text-2xl font-semibold text-neutral-100">{{ t('me.settingsTitle') }}</h1>
      <p class="mt-1 text-sm text-neutral-500">{{ t('me.settingsSubtitle') }}</p>
    </header>

    <div class="mt-6 space-y-6">
      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm font-medium text-neutral-200">{{ t('me.profile') }}</h2>

        <div class="mt-4 flex items-center gap-4">
          <img
            v-if="auth.user?.avatarUrl"
            :src="auth.user.avatarUrl"
            alt=""
            class="h-16 w-16 rounded-full object-cover"
          />
          <div
            v-else
            class="flex h-16 w-16 items-center justify-center rounded-full bg-sky-500/20 text-xl text-sky-200"
          >
            {{ (auth.user?.nickname || auth.user?.username || '?').slice(0, 1).toUpperCase() }}
          </div>
          <div>
            <button
              type="button"
              class="rounded-full border border-white/10 px-3 py-1.5 text-xs text-neutral-300 hover:text-white disabled:opacity-50"
              :disabled="uploadingAvatar"
              @click="avatarInput?.click()"
            >
              {{ uploadingAvatar ? t('me.saving') : t('me.changeAvatar') }}
            </button>
            <input
              ref="avatarInput"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="hidden"
              @change="onAvatar"
            />
          </div>
        </div>

        <div class="mt-5 grid gap-4 sm:grid-cols-2">
          <label class="space-y-1.5 text-xs text-neutral-500">
            {{ t('me.nickname') }}
            <input
              v-model="profile.nickname"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            {{ t('me.website') }}
            <input
              v-model="profile.website"
              class="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500 sm:col-span-2">
            {{ t('me.bio') }}
            <textarea
              v-model="profile.bio"
              rows="3"
              class="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-neutral-200 outline-none focus:border-sky-400/50"
            />
          </label>
          <label class="space-y-1.5 text-xs text-neutral-500">
            {{ t('me.locale') }}
            <select
              v-model="profile.locale"
              class="w-full rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-neutral-300 outline-none"
            >
              <option value="zh-CN">中文</option>
              <option value="en">English</option>
            </select>
          </label>
          <div class="space-y-1.5 text-xs text-neutral-500">
            {{ t('me.nsfwPref') }}
            <div class="flex h-[42px] items-center rounded-xl border border-white/10 bg-neutral-900/80 p-1">
              <button
                type="button"
                class="h-8 flex-1 rounded-lg text-xs transition"
                :class="profile.nsfwPref ? 'bg-rose-500/15 text-rose-200' : 'text-neutral-500 hover:text-neutral-300'"
                @click="profile.nsfwPref = true"
              >
                {{ t('me.nsfwShow') }}
              </button>
              <button
                type="button"
                class="h-8 flex-1 rounded-lg text-xs transition"
                :class="!profile.nsfwPref ? 'bg-white/10 text-neutral-200' : 'text-neutral-500 hover:text-neutral-300'"
                @click="profile.nsfwPref = false"
              >
                {{ t('me.nsfwHide') }}
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          class="mt-5 rounded-xl bg-sky-500 px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-sky-400 disabled:opacity-50"
          :disabled="savingProfile"
          @click="saveProfile"
        >
          {{ t('me.saveProfile') }}
        </button>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm font-medium text-neutral-200">{{ t('me.email') }}</h2>
        <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span class="text-neutral-300">{{ auth.user?.email }}</span>
          <span
            class="rounded-full px-2 py-0.5 text-[11px]"
            :class="
              auth.user?.emailVerified
                ? 'bg-emerald-500/15 text-emerald-200'
                : 'bg-amber-500/15 text-amber-200'
            "
          >
            {{ auth.user?.emailVerified ? t('me.verified') : t('me.unverified') }}
          </span>
          <button
            v-if="!auth.user?.emailVerified"
            type="button"
            class="text-xs text-sky-300 hover:text-sky-200"
            @click="sendVerification"
          >
            {{ verificationSent ? t('me.verificationSent') : t('me.verifyEmail') }}
          </button>
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm font-medium text-neutral-200">{{ t('me.password') }}</h2>
        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            v-model="password.current"
            type="password"
            autocomplete="current-password"
            :placeholder="t('me.currentPassword')"
            class="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
          />
          <input
            v-model="password.next"
            type="password"
            autocomplete="new-password"
            :placeholder="t('me.newPassword')"
            class="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-neutral-200 outline-none placeholder:text-neutral-600 focus:border-sky-400/50"
          />
        </div>
        <button
          type="button"
          class="mt-4 rounded-xl border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white disabled:opacity-50"
          :disabled="savingPassword || !password.current || !password.next"
          @click="changePassword"
        >
          {{ t('me.changePassword') }}
        </button>
      </section>

      <section class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 class="text-sm font-medium text-neutral-200">{{ t('me.export') }}</h2>
        <p class="mt-1 text-xs text-neutral-500">{{ t('me.exportHint') }}</p>
        <button
          type="button"
          class="mt-3 rounded-xl border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
          @click="exportData"
        >
          {{ t('me.export') }} JSON
        </button>
      </section>

      <section class="rounded-2xl border border-rose-400/20 bg-rose-500/[0.03] p-5">
        <h2 class="text-sm font-medium text-rose-200">{{ t('me.deletion') }}</h2>
        <p class="mt-1 text-xs leading-5 text-neutral-500">{{ t('me.deletionHint') }}</p>

        <div v-if="auth.user?.deletionRequestedAt" class="mt-3 space-y-2">
          <p class="text-sm text-amber-200">
            {{ t('me.deletionPending') }}
            <span v-if="deletionDate" class="text-neutral-400">· {{ deletionDate }}</span>
          </p>
          <button
            type="button"
            class="rounded-xl border border-white/10 px-4 py-2 text-sm text-neutral-300 hover:text-white"
            @click="cancelDeletion"
          >
            {{ t('me.cancelDeletion') }}
          </button>
        </div>

        <button
          v-else
          type="button"
          class="mt-3 rounded-xl border border-rose-400/30 px-4 py-2 text-sm text-rose-200 hover:bg-rose-500/10"
          @click="requestDeletion"
        >
          {{ t('me.deleteAccount') }}
        </button>
      </section>
    </div>
  </MeLayout>
</template>
