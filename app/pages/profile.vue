<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { toast } from "vue-sonner";
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  QrCode,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import AvatarEditorSheet from "~/components/matchbox/AvatarEditorSheet.vue";
import MyContactCode from "~/components/matchbox/MyContactCode.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { initDeviceIdentity } from "~/composables/useDeviceIdentity";
import { getSupabaseClient } from "~/utils/supabase";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { wipeAllDeviceData } from "~/utils/wipe-device";
import { saveCryptoIdentity } from "~~/shared/identity/identity";
import type { AvatarCustomConfig } from "~~/shared/identity/types";
import {
  DM_ALLOWANCE,
  GENDER_LABELS,
  HI_ALLOWANCE,
  type GenderOption,
  type RadarBalance,
} from "~~/shared/matchbox/types";
import { useMatchbox } from "~/composables/useMatchbox";

useSeoMeta({
  title: "Profile & Identity — Dropnote",
  description:
    "Your anonymous on-device identity, unified Avatar Studio, personal add-me QR, Hi & Direct Message balances, and Radar profile on dropnote.ch.",
  ogTitle: "Profile & Identity — Dropnote",
  ogDescription: "Anonymous on-device identity, unified Avatar Studio, and Radar profile.",
});

const {
  state,
  hiBalance,
  dmBalance,
  activeMatchCount,
  remotePhotoUrl,
  remoteAvatarMode,
  setRemoteBalance,
  setRemoteAvatar,
  setIdentity,
  setPresence,
} = useMatchbox();
const identity = computed(() => state.value.identity);
const { copyText } = useCopyFeedback();
const { authed, session, ready: authReady } = useAuthed();

const avatarEditorOpen = ref(false);
const qrOpen = ref(false);
const showKeyDetails = ref(false);
const showAccountProfile = ref(true);

const email = ref("");
const firstName = ref("");
const ageInput = ref<string>("");
const photoUrl = ref<string | null>(null);
const avatarMode = ref<"photo" | "cartoon">("cartoon");
const gender = ref<"" | GenderOption>("");
const bio = ref("");
const interests = ref<string[]>([]);
const interestDraft = ref("");
const savingCloud = ref(false);

// Password management state
const hasPassword = ref(false);
const showPasswordSection = ref(false);
const currentPassword = ref("");
const newPassword = ref("");
const confirmNewPassword = ref("");
const showPasswordInputs = ref(false);
const savingPassword = ref(false);
const passwordError = ref<string | null>(null);

// Account deletion state
const deleteAccountOpen = ref(false);
const deleteConfirmText = ref("");
const deletingAccount = ref(false);
const deleteAccountError = ref<string | null>(null);

const GENDER_OPTIONS: Array<{ v: GenderOption; l: string }> = [
  { v: "woman", l: "Woman" },
  { v: "man", l: "Man" },
  { v: "nonbinary", l: "Non-binary" },
  { v: "other", l: "Other" },
];

const displayAvatarUrl = computed(() => {
  if (authed.value) {
    if (avatarMode.value === "photo") {
      return photoUrl.value || remotePhotoUrl.value || identity.value?.avatarDataUrl || undefined;
    }
    return undefined;
  }
  return identity.value?.avatarDataUrl || undefined;
});

const displayBlur = computed(() => identity.value?.anonymity ?? state.value.presence.anonymity);

const heroHeading = computed(() => {
  if (authed.value && firstName.value.trim()) {
    const parsedAge = Number(ageInput.value);
    if (Number.isFinite(parsedAge) && parsedAge >= 18 && parsedAge <= 120) {
      return `${firstName.value.trim()}, ${Math.trunc(parsedAge)}`;
    }
    return firstName.value.trim();
  }
  return identity.value?.id ?? "Anonymous";
});

const heroSubline = computed(() => {
  const parts: string[] = [];
  if (authed.value && gender.value) parts.push(GENDER_LABELS[gender.value]);
  if (authed.value && firstName.value.trim() && identity.value?.id) parts.push(identity.value.id);
  return parts.join(" · ");
});

watch(
  authed,
  (isAuthed) => {
    if (!isAuthed) return;
    apiPost<{
      first_name: string | null;
      age: number | null;
      photo_url: string | null;
      avatar_mode: "photo" | "cartoon";
      avatar_config: AvatarCustomConfig | null;
      anonymity: number;
      gender: GenderOption | null;
      bio: string | null;
      interests: string[];
      balance?: RadarBalance;
    }>("/api/profile/get", {})
      .then((p) => {
        if (!p) return;
        firstName.value = p.first_name ?? "";
        ageInput.value = typeof p.age === "number" ? String(p.age) : "";
        photoUrl.value = p.photo_url ?? null;
        avatarMode.value = p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon";
        gender.value = p.gender ?? "";
        bio.value = p.bio ?? "";
        interests.value = Array.isArray(p.interests) ? p.interests : [];
        setRemoteAvatar(avatarMode.value, photoUrl.value);
        if (p.balance) setRemoteBalance(p.balance);
        if (identity.value && p.avatar_config && !identity.value.avatarConfig) {
          setIdentity({ avatarConfig: p.avatar_config, anonymity: p.anonymity });
        }
      })
      .catch(() => {});

    const supabase = getSupabaseClient();
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        const u = data.user ?? session.value?.user;
        email.value = u?.email ?? "";
        hasPassword.value = u?.user_metadata?.has_password === true;
      })
      .catch(() => {
        const u = session.value?.user;
        email.value = u?.email ?? "";
        hasPassword.value = u?.user_metadata?.has_password === true;
      });
  },
  { immediate: true },
);

function copyHandle() {
  if (!identity.value?.id) return;
  void copyText(identity.value.id, "Identity handle copied");
}

function parseOptionalAge(): number | null {
  const trimmed = ageInput.value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  const whole = Math.trunc(n);
  if (whole < 18 || whole > 120) return null;
  return whole;
}

async function handleSaveAccountProfile() {
  const trimmedAge = ageInput.value.trim();
  const parsedAge = parseOptionalAge();
  if (trimmedAge && parsedAge === null) {
    toast.error("Age must be between 18 and 120 (or left blank).");
    return;
  }

  savingCloud.value = true;
  try {
    await apiPost("/api/profile/update", {
      firstName: firstName.value.trim() || null,
      age: parsedAge,
      photoUrl: photoUrl.value,
      gender: gender.value || null,
      bio: bio.value.trim() || null,
      avatarMode: avatarMode.value,
      interests: interests.value,
      anonToken: getAnonToken() || undefined,
    });
    // Refresh Radar presence so updated profile shows immediately
    setPresence({ checkedInAt: Date.now() });
    toast.success("Profile saved & synced to Radar");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not save profile.");
  } finally {
    savingCloud.value = false;
  }
}

function addInterest() {
  const v = interestDraft.value.trim().slice(0, 24);
  if (!v || interests.value.includes(v) || interests.value.length >= 8) return;
  interests.value = [...interests.value, v];
  interestDraft.value = "";
}

async function handleSignOut() {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
  email.value = "";
  hasPassword.value = false;
  setRemoteBalance(null);
  setRemoteAvatar("cartoon", null);
  toast.success("Signed out — now using anonymous device mode");
  await navigateTo("/");
}

async function handleSavePassword() {
  if (savingPassword.value) return;
  passwordError.value = null;

  if (hasPassword.value && !currentPassword.value) {
    passwordError.value = "Enter your current password.";
    return;
  }
  if (newPassword.value.length < 8) {
    passwordError.value = "New password must be at least 8 characters.";
    return;
  }
  if (newPassword.value !== confirmNewPassword.value) {
    passwordError.value = "New passwords do not match.";
    return;
  }

  savingPassword.value = true;
  try {
    const supabase = getSupabaseClient();

    if (hasPassword.value) {
      if (!email.value) {
        passwordError.value = "Account email could not be resolved. Please sign in again.";
        return;
      }
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: email.value,
        password: currentPassword.value,
      });
      if (verifyErr) {
        passwordError.value = "Current password is incorrect.";
        return;
      }
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword.value,
      data: { has_password: true },
    });
    if (error) throw error;

    const wasChanging = hasPassword.value;
    hasPassword.value = true;
    currentPassword.value = "";
    newPassword.value = "";
    confirmNewPassword.value = "";
    showPasswordSection.value = false;
    toast.success(wasChanging ? "Password updated" : "Password set for your account");
  } catch (e) {
    passwordError.value = e instanceof Error ? e.message : "Could not update password.";
  } finally {
    savingPassword.value = false;
  }
}

function openDeleteAccountModal() {
  deleteConfirmText.value = "";
  deleteAccountError.value = null;
  deleteAccountOpen.value = true;
}

async function handleDeleteAccount() {
  if (deletingAccount.value) return;
  if (deleteConfirmText.value.trim().toUpperCase() !== "DELETE") {
    deleteAccountError.value = "Type DELETE to confirm permanent account deletion.";
    return;
  }

  deletingAccount.value = true;
  deleteAccountError.value = null;
  try {
    await apiPost("/api/account/delete", {
      confirm: "DELETE",
      anonToken: getAnonToken() || undefined,
    });
    await wipeAllDeviceData();
    deleteAccountOpen.value = false;
    email.value = "";
    hasPassword.value = false;
    toast.success("Your account and all data have been permanently deleted.");
    await navigateTo("/");
    void initDeviceIdentity();
  } catch (e) {
    deleteAccountError.value =
      e instanceof Error ? e.message : "Could not delete account. Please try again.";
  } finally {
    deletingAccount.value = false;
  }
}

async function handleAvatarSave(patch: {
  avatarMode: "cartoon" | "photo";
  avatarConfig?: AvatarCustomConfig;
  avatarDataUrl?: string;
  remotePhotoUrl?: string | null;
  anonymity: number;
}) {
  if (!identity.value) return;

  const nextRemotePhoto =
    patch.avatarMode === "photo"
      ? (patch.remotePhotoUrl ?? photoUrl.value ?? remotePhotoUrl.value)
      : photoUrl.value;

  avatarMode.value = patch.avatarMode;
  if (patch.remotePhotoUrl !== undefined) {
    photoUrl.value = patch.remotePhotoUrl;
  }
  setRemoteAvatar(patch.avatarMode, nextRemotePhoto ?? null);

  const updated = {
    ...identity.value,
    avatarConfig: patch.avatarConfig,
    avatarDataUrl: patch.avatarMode === "photo" ? patch.avatarDataUrl : undefined,
    anonymity: patch.anonymity,
  };
  setIdentity({
    avatarConfig: patch.avatarConfig,
    avatarDataUrl: patch.avatarMode === "photo" ? patch.avatarDataUrl : undefined,
    anonymity: patch.anonymity,
  });
  setPresence({
    anonymity: patch.anonymity,
    showPhoto: patch.avatarMode === "photo",
    checkedInAt: Date.now(),
  });
  saveCryptoIdentity(updated);

  if (authed.value) {
    try {
      await apiPost("/api/profile/update", {
        avatarMode: patch.avatarMode,
        ...(patch.remotePhotoUrl !== undefined ? { photoUrl: patch.remotePhotoUrl } : {}),
        avatarConfig: patch.avatarConfig ?? null,
        anonymity: patch.anonymity,
        avatarSeed: identity.value.avatarSeed || identity.value.publicKeyHex,
        anonToken: getAnonToken() || undefined,
      });
      toast.success("Avatar synced to Profile & Radar");
    } catch {
      toast.success("Avatar saved locally");
    }
  } else {
    toast.success("Avatar updated");
  }
}
</script>

<template>
  <AppShell
    title="Profile"
    :subtitle="authed && email ? `Signed in · ${email}` : 'Anonymous · On this device'"
  >
    <div class="space-y-4">
      <!-- 1. Unified Identity & Avatar Hero -->
      <section v-if="identity" class="surface-card space-y-4 p-5">
        <div class="flex items-center gap-4">
          <button
            type="button"
            aria-label="Open Avatar Studio"
            class="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            @click="avatarEditorOpen = true"
          >
            <CartoonAvatar
              :seed="identity.avatarSeed || identity.publicKeyHex"
              :size="76"
              :fuzz="displayBlur"
              :config="identity.avatarConfig"
              :image-url="displayAvatarUrl"
            />
            <span
              class="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full border-2 border-surface bg-primary text-primary-foreground shadow-sm transition-transform group-active:scale-95"
            >
              <Camera class="size-3.5" aria-hidden="true" />
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <h2 class="truncate font-display text-lg font-bold tracking-wide text-foreground">
                {{ heroHeading }}
              </h2>
              <button
                type="button"
                aria-label="Copy identity handle"
                class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                @click="copyHandle"
              >
                <Copy class="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <p v-if="heroSubline" class="truncate text-xs text-muted-foreground">
              {{ heroSubline }}
            </p>

            <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1 font-mono text-primary">
                <KeyRound class="size-3" aria-hidden="true" />
                {{ identity.demoFallback ? "CSPRNG Keys" : identity.algorithm }}
              </span>
              <span aria-hidden="true">·</span>
              <span
                v-if="authed"
                class="inline-flex items-center gap-1 font-medium text-emerald-500"
              >
                <ShieldCheck class="size-3" aria-hidden="true" />
                Signed in
              </span>
              <span v-else class="text-muted-foreground">Anonymous</span>
              <span aria-hidden="true">·</span>
              <span class="font-mono tabular-nums">
                {{ Math.round(displayBlur * 100) }}% blur
              </span>
            </p>
          </div>
        </div>

        <!-- Primary Actions -->
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 text-xs font-semibold text-foreground hover:bg-surface-2/80"
            @click="avatarEditorOpen = true"
          >
            <Camera class="size-4 text-primary" aria-hidden="true" />
            <span>Avatar Studio</span>
          </button>

          <button
            type="button"
            class="theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-soft"
            @click="qrOpen = true"
          >
            <QrCode class="size-4" aria-hidden="true" />
            <span>Share QR</span>
          </button>
        </div>

        <!-- Collapsible Cryptographic Details -->
        <div class="border-t border-border pt-2">
          <button
            type="button"
            class="flex min-h-10 w-full items-center justify-between py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            @click="showKeyDetails = !showKeyDetails"
          >
            <span>Cryptographic key details</span>
            <ChevronUp v-if="showKeyDetails" class="size-4" aria-hidden="true" />
            <ChevronDown v-else class="size-4" aria-hidden="true" />
          </button>

          <dl v-if="showKeyDetails" class="mt-2 space-y-2 rounded-xl bg-surface-2 p-3 text-xs">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Handle</dt>
              <dd class="truncate font-mono text-foreground">{{ identity.id }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Public key</dt>
              <dd class="truncate font-mono text-foreground">
                {{ identity.publicKeyHex.slice(0, 12) }}…{{ identity.publicKeyHex.slice(-8) }}
              </dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Account</dt>
              <dd class="text-foreground">
                {{ authed ? "Email-backed · Multi-device" : "Anonymous · This device only" }}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- 2. Real Server-Backed Allowances -->
      <section class="grid grid-cols-2 gap-3">
        <NuxtLink to="/radar" class="surface-card block p-4 transition-colors hover:border-primary/40">
          <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Hi balance
          </p>
          <p class="mt-1 font-display text-2xl font-bold tabular-nums">
            {{ hiBalance }}<span class="text-sm font-normal text-muted-foreground">/{{ HI_ALLOWANCE }}</span>
          </p>
          <p class="mt-0.5 text-[11px] text-muted-foreground">24h rolling refund</p>
        </NuxtLink>

        <NuxtLink to="/radar" class="surface-card block p-4 transition-colors hover:border-primary/40">
          <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Direct messages
          </p>
          <p class="mt-1 font-display text-2xl font-bold tabular-nums">
            {{ dmBalance }}<span class="text-sm font-normal text-muted-foreground">/{{ DM_ALLOWANCE }}</span>
          </p>
          <p class="mt-0.5 text-[11px] text-muted-foreground">
            {{ activeMatchCount }} active {{ activeMatchCount === 1 ? "chat" : "chats" }} · 24h refund
          </p>
        </NuxtLink>
      </section>

      <!-- 3. Account: Anonymous vs Signed-In Radar Profile -->
      <section v-if="authReady && !authed" class="surface-card space-y-3 p-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 space-y-1">
            <p class="text-sm font-semibold text-foreground">Sign in with Email</p>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Right now you're anonymous on this device. Sign in with a 6-digit email code to back
              up your identity across devices and unlock Radar &amp; Spaces.
            </p>
          </div>
          <NuxtLink
            :to="{ path: '/auth', query: { next: '/profile' } }"
            class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            <Mail class="size-3.5" aria-hidden="true" />
            <span>Sign in</span>
          </NuxtLink>
        </div>
      </section>

      <section v-if="authed" class="surface-card overflow-hidden">
        <button
          type="button"
          class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
          @click="showAccountProfile = !showAccountProfile"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <ShieldCheck class="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
              <span class="text-sm font-semibold text-foreground">Radar Profile &amp; Account</span>
            </div>
            <p class="truncate text-xs text-muted-foreground">
              {{ email || "Email verified" }} · Powers your card on Radar
            </p>
          </div>
          <ChevronUp
            v-if="showAccountProfile"
            class="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <ChevronDown v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>

        <div v-if="showAccountProfile" class="space-y-4 border-t border-border p-4">
          <p class="text-xs leading-relaxed text-muted-foreground">
            These details appear on your Radar discovery card so nearby people can filter and match
            with you. Manage your Cartoon or Real Photo and privacy blur in
            <button
              type="button"
              class="font-semibold text-primary hover:underline"
              @click="avatarEditorOpen = true"
            >
              Avatar Studio
            </button>
            above.
          </p>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label
                for="profile-first-name"
                class="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                First name
              </label>
              <input
                id="profile-first-name"
                v-model="firstName"
                type="text"
                maxlength="40"
                placeholder="Alex"
                class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
            </div>
            <div>
              <label
                for="profile-age"
                class="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                Age (optional)
              </label>
              <input
                id="profile-age"
                v-model="ageInput"
                type="number"
                inputmode="numeric"
                min="18"
                max="120"
                placeholder="18+"
                class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
            </div>
          </div>

          <div>
            <span class="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Gender (optional)
            </span>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                v-for="g in GENDER_OPTIONS"
                :key="g.v"
                type="button"
                :class="[
                  'min-h-11 rounded-xl text-xs font-medium transition-colors',
                  gender === g.v
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-surface-2 text-muted-foreground hover:text-foreground',
                ]"
                @click="gender = gender === g.v ? '' : g.v"
              >
                {{ g.l }}
              </button>
            </div>
          </div>

          <div>
            <label
              for="profile-bio"
              class="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Short bio (optional)
            </label>
            <textarea
              id="profile-bio"
              v-model="bio"
              maxlength="300"
              rows="2"
              placeholder="Here for good coffee, indie gigs, and spontaneous walks."
              class="w-full resize-none rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <p class="text-right text-[11px] text-muted-foreground tabular-nums">
              {{ bio.length }}/300
            </p>
          </div>

          <div>
            <label
              for="profile-interest-input"
              class="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Interests (up to 8)
            </label>
            <div v-if="interests.length > 0" class="mb-2 flex flex-wrap gap-1.5">
              <button
                v-for="it in interests"
                :key="it"
                type="button"
                class="min-h-9 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary"
                @click="interests = interests.filter((x) => x !== it)"
              >
                {{ it }} ×
              </button>
            </div>
            <div class="flex gap-2">
              <input
                id="profile-interest-input"
                v-model="interestDraft"
                type="text"
                maxlength="24"
                placeholder="Techno, ramen, climbing…"
                class="min-h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                @keydown.enter.prevent="addInterest"
              />
              <button
                type="button"
                class="min-h-11 rounded-xl border border-border bg-surface-2 px-4 text-xs font-semibold text-foreground hover:bg-surface-2/80"
                @click="addInterest"
              >
                Add
              </button>
            </div>
          </div>

          <div class="flex gap-2 pt-1">
            <button
              type="button"
              :disabled="savingCloud"
              class="min-h-12 flex-1 rounded-xl bg-primary font-display text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
              @click="handleSaveAccountProfile"
            >
              {{ savingCloud ? "Saving…" : "Save Radar Profile" }}
            </button>
            <button
              type="button"
              class="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-medium text-muted-foreground hover:text-foreground"
              @click="handleSignOut"
            >
              <LogOut class="size-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 3b. Password & Account Deletion (Signed-in only) -->
      <section v-if="authed" class="surface-card overflow-hidden">
        <button
          type="button"
          class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
          @click="
            showPasswordSection = !showPasswordSection;
            passwordError = null;
          "
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <Lock class="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span class="text-sm font-semibold text-foreground">
                {{ hasPassword ? "Change Password" : "Set Password" }}
              </span>
            </div>
            <p class="truncate text-xs text-muted-foreground">
              {{
                hasPassword
                  ? "Update your email & password sign-in credential"
                  : "Add a password so you can sign in without waiting for an email code"
              }}
            </p>
          </div>
          <ChevronUp
            v-if="showPasswordSection"
            class="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <ChevronDown v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>

        <form
          v-if="showPasswordSection"
          class="space-y-3 border-t border-border p-4"
          @submit.prevent="handleSavePassword"
        >
          <div v-if="hasPassword" class="space-y-1">
            <label
              for="profile-current-password"
              class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Current password
            </label>
            <input
              id="profile-current-password"
              v-model="currentPassword"
              :type="showPasswordInputs ? 'text' : 'password'"
              autocomplete="current-password"
              required
              placeholder="Enter current password"
              class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          <div class="space-y-1">
            <label
              for="profile-new-password"
              class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              {{ hasPassword ? "New password" : "Password" }}
            </label>
            <div class="relative">
              <input
                id="profile-new-password"
                v-model="newPassword"
                :type="showPasswordInputs ? 'text' : 'password'"
                autocomplete="new-password"
                required
                minlength="8"
                placeholder="At least 8 characters"
                class="min-h-11 w-full rounded-xl border border-border bg-surface-2 pr-10 pl-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
              <button
                type="button"
                class="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
                :aria-label="showPasswordInputs ? 'Hide passwords' : 'Show passwords'"
                @click="showPasswordInputs = !showPasswordInputs"
              >
                <EyeOff v-if="showPasswordInputs" class="size-4" aria-hidden="true" />
                <Eye v-else class="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <label
              for="profile-confirm-password"
              class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              Confirm {{ hasPassword ? "new " : "" }}password
            </label>
            <input
              id="profile-confirm-password"
              v-model="confirmNewPassword"
              :type="showPasswordInputs ? 'text' : 'password'"
              autocomplete="new-password"
              required
              minlength="8"
              placeholder="Re-enter password"
              class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          <p
            v-if="passwordError"
            class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {{ passwordError }}
          </p>

          <button
            type="submit"
            :disabled="savingPassword"
            class="min-h-11 w-full rounded-xl bg-primary font-display text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
          >
            {{
              savingPassword
                ? "Saving…"
                : hasPassword
                  ? "Update Password"
                  : "Set Password"
            }}
          </button>

          <p v-if="hasPassword" class="text-[11px] leading-relaxed text-muted-foreground">
            Forgot your current password? Sign out and sign back in using a 6-digit email code to
            set a new password.
          </p>
        </form>

        <!-- Delete Account Danger Zone -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-destructive/5 px-4 py-3.5">
          <div class="min-w-0 flex-1 space-y-0.5">
            <p class="text-xs font-semibold text-destructive">Delete account &amp; all data</p>
            <p class="text-[11px] leading-relaxed text-muted-foreground">
              Permanently deletes your account, chats, Notes, hosted Spaces, and all on-device data.
            </p>
          </div>
          <button
            type="button"
            class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/15 px-3.5 text-xs font-semibold text-destructive hover:bg-destructive/25"
            @click="openDeleteAccountModal"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>Delete account</span>
          </button>
        </div>
      </section>

      <!-- 4. Settings & App Controls -->
      <nav aria-label="Profile shortcuts" class="surface-card overflow-hidden">
        <NuxtLink
          to="/settings"
          class="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted-foreground">
            <ShieldCheck class="size-4" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">Settings &amp; Safety</span>
            <span class="block text-xs text-muted-foreground">
              Blocked contacts, themes &amp; privacy architecture
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </NuxtLink>
      </nav>

      <div class="space-y-3">
        <PWAInstallButton variant="card" />
        <PushNotificationsCard variant="card" />
      </div>
    </div>

    <!-- Single Unified Avatar Studio Sheet -->
    <AvatarEditorSheet
      v-if="identity"
      :open="avatarEditorOpen"
      :identity="identity"
      :authed="authed"
      :initial-mode="authed ? avatarMode : undefined"
      :remote-photo-url="photoUrl || remotePhotoUrl"
      :initial-fuzz="displayBlur"
      @close="avatarEditorOpen = false"
      @save="handleAvatarSave"
    />

    <!-- Personal Add-Me Contact QR Sheet -->
    <BaseModal
      :open="qrOpen"
      label="Your Personal Contact QR"
      variant="sheet"
      panel-class="max-w-sm space-y-4 p-6 text-center"
      @close="qrOpen = false"
    >
      <button
        type="button"
        aria-label="Close"
        class="theme-motion absolute right-4 top-4 grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        @click="qrOpen = false"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
      <div class="space-y-1">
        <h2 class="font-display text-lg font-bold">Scan to Add Me</h2>
        <p class="text-xs text-muted-foreground">
          Let someone scan this in person with Dropnote Scan or their phone camera.
        </p>
      </div>
      <MyContactCode embedded />
    </BaseModal>

    <!-- Permanent Account Deletion Confirmation Modal -->
    <BaseModal
      :open="deleteAccountOpen"
      label="Delete account permanently"
      variant="sheet"
      backdrop-class="bg-black/70 backdrop-blur-sm"
      panel-class="max-w-md space-y-4 p-5"
      :close-on-backdrop="!deletingAccount"
      @close="!deletingAccount && (deleteAccountOpen = false)"
    >
      <div class="flex items-start gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl border border-destructive/30 bg-destructive/15 text-destructive">
          <AlertTriangle class="size-5" aria-hidden="true" />
        </span>
        <div class="space-y-1">
          <h2 class="font-display text-lg font-bold text-foreground">Delete your account?</h2>
          <p class="text-xs leading-relaxed text-muted-foreground">
            This action is immediate and permanent. Everything owned by your account will be erased:
          </p>
        </div>
      </div>

      <ul class="space-y-1 rounded-xl border border-border bg-surface-2 p-3 text-xs text-muted-foreground">
        <li>• Your Supabase account, email login &amp; Radar profile</li>
        <li>• All chats, messages, and contact requests</li>
        <li>• All dropped Notes &amp; personal QR codes</li>
        <li>• All hosted Spaces (visitors checked out automatically)</li>
        <li>• All local keys, cached chats &amp; state on this device</li>
      </ul>

      <div class="space-y-1.5">
        <label
          for="delete-account-confirm"
          class="block text-xs font-semibold text-foreground"
        >
          Type <span class="font-mono text-destructive">DELETE</span> to confirm
        </label>
        <input
          id="delete-account-confirm"
          v-model="deleteConfirmText"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          placeholder="DELETE"
          class="min-h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm uppercase tracking-wider text-foreground outline-none focus:border-destructive"
        />
      </div>

      <p
        v-if="deleteAccountError"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ deleteAccountError }}
      </p>

      <div class="space-y-2">
        <button
          type="button"
          :disabled="deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'"
          class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-destructive px-4 text-sm font-semibold text-destructive-foreground disabled:opacity-50"
          @click="handleDeleteAccount"
        >
          <Trash2 class="size-4" aria-hidden="true" />
          <span>{{ deletingAccount ? "Deleting everything…" : "Permanently delete account" }}</span>
        </button>
        <button
          type="button"
          :disabled="deletingAccount"
          class="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
          @click="deleteAccountOpen = false"
        >
          Cancel
        </button>
      </div>
    </BaseModal>
  </AppShell>
</template>
