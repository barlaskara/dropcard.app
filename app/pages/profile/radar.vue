<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { toast } from "vue-sonner";
import { Camera, Loader2, Radio, WifiOff } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import AvatarEditorSheet from "~/components/matchbox/AvatarEditorSheet.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import { setUserRadarEnabled, useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { apiClient } from "~/adapters/web/apiClient";
import {
  fetchProfileCached,
  invalidateCachedProfile,
} from "~/features/profile/useCachedProfile";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { saveCryptoIdentity } from "~~/shared/identity/identity";
import type { AvatarCustomConfig } from "~~/shared/identity/types";
import type { GenderOption, RadarBalance } from "~~/shared/matchbox/types";

useSeoMeta({
  title: "Radar Profile — DropNote",
  description:
    "Customize the name, age, gender, bio, interests, and avatar shown on your Radar discovery card on dropnote.ch.",
  ogTitle: "Radar Profile — DropNote",
  ogDescription: "Edit your Radar discovery card, bio, interests, and avatar on dropnote.ch.",
});

const {
  state,
  remotePhotoUrl,
  setRemoteBalance,
  setRemoteAvatar,
  setIdentity,
  setPresence,
} = useMatchbox();
const identity = computed(() => state.value.identity);
const { authed, ready: authReady, canAccessRadarSpaces, userRadarEnabled } = useAuthed();
const isOnline = useOnlineStatus();
const retrying = ref(false);
const togglingRadar = ref(false);

async function handleToggleRadar() {
  if (togglingRadar.value || !isOnline.value) return;
  togglingRadar.value = true;
  const nextVal = !userRadarEnabled.value;
  try {
    await setUserRadarEnabled(nextVal);
    toast.success(
      nextVal
        ? "Radar enabled"
        : "Radar turned off — you are hidden from nearby discovery.",
    );
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update Radar setting."));
  } finally {
    togglingRadar.value = false;
  }
}

async function retryConnection() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    await checkConnection();
  } finally {
    retrying.value = false;
  }
}

const avatarEditorOpen = ref(false);
const loadingProfile = ref(false);
const savingCloud = ref(false);

const firstName = ref("");
const ageInput = ref<string>("");
const photoUrl = ref<string | null>(null);
const avatarMode = ref<"photo" | "cartoon">("cartoon");
const gender = ref<"" | GenderOption>("");
const bio = ref("");
const interests = ref<string[]>([]);
const interestDraft = ref("");

const GENDER_OPTIONS: Array<{ v: GenderOption; l: string }> = [
  { v: "woman", l: "Woman" },
  { v: "man", l: "Man" },
  { v: "nonbinary", l: "Non-binary" },
  { v: "other", l: "Other" },
];

const displayAvatarUrl = computed(() => {
  if (avatarMode.value === "photo") {
    return photoUrl.value || remotePhotoUrl.value || identity.value?.avatarDataUrl || undefined;
  }
  return undefined;
});

const displayBlur = computed(() => identity.value?.anonymity ?? state.value.presence.anonymity);

watch(
  authed,
  (isAuthed) => {
    if (!isAuthed) return;
    loadingProfile.value = true;
    fetchProfileCached()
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
      .catch(() => {})
      .finally(() => {
        loadingProfile.value = false;
      });
  },
  { immediate: true },
);

function parseOptionalAge(): number | null {
  const trimmed = ageInput.value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  const whole = Math.trunc(n);
  if (whole < 18 || whole > 120) return null;
  return whole;
}

function addInterest() {
  const v = interestDraft.value.trim().slice(0, 24);
  if (!v || interests.value.includes(v) || interests.value.length >= 8) return;
  interests.value = [...interests.value, v];
  interestDraft.value = "";
}

async function handleSaveRadarProfile() {
  const trimmedAge = ageInput.value.trim();
  const parsedAge = parseOptionalAge();
  if (trimmedAge && parsedAge === null) {
    toast.error("Age must be between 18 and 120 (or left blank).");
    return;
  }

  savingCloud.value = true;
  try {
    await apiClient.profile.update({
      firstName: firstName.value.trim() || null,
      age: parsedAge,
      photoUrl: photoUrl.value,
      gender: gender.value || null,
      bio: bio.value.trim() || null,
      avatarMode: avatarMode.value,
      interests: interests.value,
    });
    invalidateCachedProfile();
    setPresence({ checkedInAt: Date.now() });
    toast.success("Radar profile saved & synced");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save profile."));
  } finally {
    savingCloud.value = false;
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

  try {
    await apiClient.profile.update({
      avatarMode: patch.avatarMode,
      ...(patch.remotePhotoUrl !== undefined ? { photoUrl: patch.remotePhotoUrl } : {}),
      avatarConfig: patch.avatarConfig ?? null,
      anonymity: patch.anonymity,
      avatarSeed: identity.value.avatarSeed || identity.value.publicKeyHex,
    });
    invalidateCachedProfile();
    toast.success("Avatar synced to Profile & Radar");
  } catch {
    toast.success("Avatar saved locally");
  }
}
</script>

<template>
  <AppShell
    title="Radar Profile"
    subtitle="Customize how you appear on Radar"
    :back="{ to: '/profile', label: 'Profile' }"
  >
    <template v-if="authed && canAccessRadarSpaces" #right>
      <NuxtLink
        to="/radar"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <Radio class="size-3.5 text-primary" aria-hidden="true" />
        <span>Open Radar</span>
      </NuxtLink>
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && (!authReady || (!authed && canAccessRadarSpaces))"
      title="You are currently offline"
      description="Editing and syncing your Radar discovery profile requires an internet connection."
      :retrying="retrying"
      @retry="retryConnection"
    />

    <div
      v-else-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <FeatureUnavailableCard
      v-else-if="!canAccessRadarSpaces"
      title="Radar Profile isn't in this release"
      description="Radar discovery cards are disabled for this release. Your Avatar Studio, Personal Contact QR, and AirNotes remain active."
      next-path="/profile/radar"
    />

    <RadarAuthGate
      v-else-if="!authed"
      title="Sign in for Radar Profile"
      description="Sign in with your email to customize your Radar discovery card, bio, and interests on dropnote.ch."
      next-path="/profile/radar"
    />

    <div v-else class="space-y-4">
      <div
        v-if="!isOnline"
        class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
      >
        <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
        <p class="leading-relaxed">
          You&apos;re offline — reconnect to sync Radar Profile updates to your account.
        </p>
      </div>
      <!-- Radar Discovery Toggle Card -->
      <section class="surface-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <Radio class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <h2 class="text-sm font-semibold text-foreground">Radar discovery</h2>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            Off by default. When enabled, you can browse nearby visitors and check into venue Spaces. Turning it off immediately hides you and removes active check-ins.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="userRadarEnabled"
          :disabled="togglingRadar || !isOnline"
          class="theme-motion inline-flex min-h-10 shrink-0 items-center self-start rounded-xl border border-border px-3.5 text-xs font-semibold disabled:opacity-50 sm:self-auto"
          :class="
            userRadarEnabled
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-surface-2 text-muted-foreground'
          "
          @click="void handleToggleRadar()"
        >
          {{ togglingRadar ? "Saving…" : userRadarEnabled ? "Enabled" : "Off" }}
        </button>
      </section>

      <!-- Avatar & Blur Quick Card -->
      <section v-if="identity" class="surface-card flex items-center gap-3.5 p-4">
        <button
          type="button"
          aria-label="Open Avatar Studio"
          class="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          @click="avatarEditorOpen = true"
        >
          <CartoonAvatar
            :seed="identity.avatarSeed || identity.publicKeyHex"
            :size="56"
            :fuzz="displayBlur"
            :config="identity.avatarConfig"
            :image-url="displayAvatarUrl"
          />
          <span
            class="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-surface bg-primary text-primary-foreground shadow-sm"
          >
            <Camera class="size-3" aria-hidden="true" />
          </span>
        </button>

        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-foreground">Radar Avatar &amp; Blur</p>
          <p class="text-xs text-muted-foreground">
            {{ avatarMode === "photo" ? "Real photo" : "Cartoon avatar" }} ·
            {{ Math.round(displayBlur * 100) }}% privacy blur
          </p>
        </div>

        <button
          type="button"
          class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold text-foreground hover:bg-surface-2/80"
          @click="avatarEditorOpen = true"
        >
          <Camera class="size-3.5 text-primary" aria-hidden="true" />
          <span>Edit</span>
        </button>
      </section>

      <!-- Radar Discovery Details Form -->
      <form class="surface-card space-y-4 p-5" @submit.prevent="handleSaveRadarProfile">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs leading-relaxed text-muted-foreground">
            These details appear on your Radar discovery card so nearby people can filter and match
            with you.
          </p>
          <Loader2
            v-if="loadingProfile"
            class="size-4 shrink-0 animate-spin text-primary"
            aria-hidden="true"
          />
        </div>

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
            rows="3"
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

        <button
          type="submit"
          :disabled="savingCloud"
          class="min-h-12 w-full rounded-xl bg-primary font-display text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
        >
          {{ savingCloud ? "Saving…" : "Save Radar Profile" }}
        </button>
      </form>
    </div>

    <AvatarEditorSheet
      v-if="identity"
      :open="avatarEditorOpen"
      :identity="identity"
      :authed="authed"
      :initial-mode="avatarMode"
      :initial-gender="gender || null"
      :initial-age="ageInput ? Number(ageInput) : null"
      :remote-photo-url="photoUrl || remotePhotoUrl"
      :initial-fuzz="displayBlur"
      @close="avatarEditorOpen = false"
      @save="handleAvatarSave"
    />
  </AppShell>
</template>
