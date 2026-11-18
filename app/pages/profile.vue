<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { toast } from "vue-sonner";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  QrCode,
  ShieldCheck,
  X,
} from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import AvatarEditorSheet from "~/components/matchbox/AvatarEditorSheet.vue";
import MyContactCode from "~/components/matchbox/MyContactCode.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import RecoverySetup from "~/components/matchbox/RecoverySetup.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { getSupabaseClient } from "~/utils/supabase";
import { apiPost } from "~/utils/api";
import { saveCryptoIdentity } from "~~/shared/identity/identity";
import type { AvatarCustomConfig } from "~~/shared/identity/types";
import { HI_ALLOWANCE, MAX_ACTIVE_MATCHES, useMatchbox } from "~/composables/useMatchbox";

useHead({
  title: "Profile & Identity — Matchbox",
  meta: [
    {
      name: "description",
      content:
        "Your anonymous on-device identity, customizable avatar, personal add-me QR, Hi balance, device pairing, and optional cloud sync.",
    },
    { property: "og:title", content: "Profile & Identity — Matchbox" },
    { property: "og:description", content: "Avatar, personal QR, Hi balance, and device controls." },
  ],
});

const router = useRouter();
const { state, hiBalance, activeMatches, setIdentity, setPresence } = useMatchbox();
const identity = computed(() => state.value.identity);
const { copyText } = useCopyFeedback();
const { authed, ready: authReady } = useAuthed();
const { deviceId } = useDeviceIdentity();

const avatarEditorOpen = ref(false);
const qrOpen = ref(false);
const showKeyDetails = ref(false);
const showCloudProfile = ref(false);
const showRecovery = ref(false);

const email = ref("");
const firstName = ref("");
const age = ref<number>(21);
const photoUrl = ref<string | null>(null);
const cartoonUrl = ref<string | null>(null);
const avatarMode = ref<"photo" | "cartoon">("photo");
const gender = ref<string>("");
const bio = ref("");
const interests = ref<string[]>([]);
const interestDraft = ref("");
const savingCloud = ref(false);
const uploadingPhoto = ref(false);
const fileRef = ref<HTMLInputElement | null>(null);

const GENDER_OPTIONS = [
  { v: "woman", l: "Woman" },
  { v: "man", l: "Man" },
  { v: "nonbinary", l: "Non-b." },
  { v: "other", l: "Other" },
];

watch(
  authed,
  (isAuthed) => {
    if (!isAuthed) return;
    apiPost<any>("/api/profile/get", {})
      .then((p) => {
        if (!p) return;
        firstName.value = p.first_name ?? "";
        age.value = p.age ?? 21;
        photoUrl.value = p.photo_url ?? null;
        cartoonUrl.value = p.cartoon_url ?? null;
        avatarMode.value = p.avatar_mode === "cartoon" ? "cartoon" : "photo";
        gender.value = p.gender ?? "";
        bio.value = p.bio ?? "";
        interests.value = Array.isArray(p.interests) ? p.interests : [];
      })
      .catch(() => {});

    const supabase = getSupabaseClient();
    supabase.auth.getUser().then(({ data }) => {
      email.value = data.user?.email ?? "";
    });
  },
  { immediate: true },
);

function copyHandle() {
  if (!identity.value?.id) return;
  void copyText(identity.value.id, "Identity handle copied");
}

async function handleSaveCloudProfile() {
  savingCloud.value = true;
  try {
    await apiPost("/api/profile/update", {
      firstName: firstName.value,
      age: age.value,
      photoUrl: photoUrl.value,
      gender: gender.value ? (gender.value as "woman" | "man" | "nonbinary" | "other") : null,
      bio: bio.value || null,
      avatarMode: avatarMode.value,
      interests: interests.value,
    });
    toast.success("Cloud profile saved");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not save profile.");
  } finally {
    savingCloud.value = false;
  }
}

async function handlePhotoUpload(file: File) {
  uploadingPhoto.value = true;
  try {
    const supabase = getSupabaseClient();
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) throw new Error("Not signed in.");
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${uid}/avatar-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("profile-photos")
      .upload(path, file, { upsert: true, cacheControl: "3600" });
    if (error) throw error;
    const { data: signed } = await supabase.storage
      .from("profile-photos")
      .createSignedUrl(path, 60 * 60 * 24 * 30);
    const newUrl = signed?.signedUrl ?? null;
    photoUrl.value = newUrl;
    await apiPost("/api/profile/update", {
      firstName: firstName.value || "You",
      age: age.value,
      photoUrl: newUrl,
    });
    toast.success("Cloud photo updated");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not upload photo.");
  } finally {
    uploadingPhoto.value = false;
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) void handlePhotoUpload(f);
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
  toast.success("Signed out of cloud sync");
  await router.push("/");
}

function handleRecoverySave(recoveryEmail: string) {
  if (!identity.value) return;
  const updated = { ...identity.value, recoveryEmail, registered: true };
  setIdentity(updated);
  saveCryptoIdentity(updated);
  toast.success("Recovery email linked");
  showRecovery.value = false;
}

function handleAvatarSave(patch: {
  avatarConfig?: AvatarCustomConfig;
  avatarDataUrl?: string;
  anonymity: number;
}) {
  if (!identity.value) return;
  const updated = {
    ...identity.value,
    avatarConfig: patch.avatarConfig,
    avatarDataUrl: patch.avatarDataUrl,
    anonymity: patch.anonymity,
  };
  setIdentity({
    avatarConfig: patch.avatarConfig,
    avatarDataUrl: patch.avatarDataUrl,
    anonymity: patch.anonymity,
  });
  setPresence({ anonymity: patch.anonymity, showPhoto: !!patch.avatarDataUrl });
  saveCryptoIdentity(updated);
  toast.success("Avatar updated");
}
</script>

<template>
  <AppShell
    title="Profile"
    :subtitle="authed && email ? `Synced · ${email}` : 'On-device anonymous identity'"
  >
    <div class="space-y-4">
      <!-- 1. Identity & Avatar Hero -->
      <section v-if="identity" class="surface-card p-5 space-y-4">
        <div class="flex items-center gap-4">
          <button
            type="button"
            aria-label="Edit avatar"
            class="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            @click="avatarEditorOpen = true"
          >
            <CartoonAvatar
              :seed="identity.avatarSeed || identity.publicKeyHex"
              :size="76"
              :fuzz="identity.anonymity ?? state.presence.anonymity"
              :config="identity.avatarConfig"
              :image-url="identity.avatarDataUrl"
            />
            <span class="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full border-2 border-surface bg-primary text-primary-foreground shadow-sm transition-transform group-active:scale-95">
              <Camera class="size-3.5" aria-hidden="true" />
            </span>
          </button>

          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <h2 class="truncate font-display text-lg font-bold tracking-wide text-foreground">
                {{ identity.id }}
              </h2>
              <button
                type="button"
                aria-label="Copy handle"
                class="rounded-lg p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                @click="copyHandle"
              >
                <Copy class="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1 font-mono text-primary">
                <KeyRound class="size-3" aria-hidden="true" />
                {{ identity.demoFallback ? "CSPRNG Keys" : identity.algorithm }}
              </span>
              <template v-if="identity.registered">
                <span aria-hidden="true">·</span>
                <span class="inline-flex items-center gap-1 text-emerald-500 font-medium">
                  <ShieldCheck class="size-3" aria-hidden="true" />
                  Backup linked
                </span>
              </template>
            </p>
          </div>
        </div>

        <!-- Mobile-Friendly Primary Actions -->
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 text-xs font-semibold text-foreground hover:bg-surface-2/80"
            @click="avatarEditorOpen = true"
          >
            <Camera class="size-4 text-primary" aria-hidden="true" />
            <span>Edit Avatar</span>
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
            class="flex w-full items-center justify-between py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            @click="showKeyDetails = !showKeyDetails"
          >
            <span>Cryptographic key details</span>
            <ChevronUp v-if="showKeyDetails" class="size-4" aria-hidden="true" />
            <ChevronDown v-else class="size-4" aria-hidden="true" />
          </button>

          <dl v-if="showKeyDetails" class="mt-2 space-y-2 rounded-xl bg-surface-2 p-3 text-xs">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Public key</dt>
              <dd class="truncate font-mono text-foreground">
                {{ identity.publicKeyHex.slice(0, 12) }}…{{ identity.publicKeyHex.slice(-8) }}
              </dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Algorithm</dt>
              <dd class="text-foreground">{{ identity.algorithm }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Privacy</dt>
              <dd class="text-foreground">On-device · Zero account</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- 2. Activity Counters -->
      <section class="grid grid-cols-2 gap-3">
        <div class="surface-card p-4">
          <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Hi balance
          </p>
          <p class="mt-1 font-display text-2xl font-bold tabular-nums">
            {{ hiBalance }}
            <span class="text-sm font-normal text-muted-foreground">/{{ HI_ALLOWANCE }}</span>
          </p>
          <p class="mt-0.5 text-[11px] text-muted-foreground">Refunds in 24h</p>
        </div>

        <div class="surface-card p-4">
          <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Matches
          </p>
          <p class="mt-1 font-display text-2xl font-bold tabular-nums">
            {{ activeMatches.length }}
            <span class="text-sm font-normal text-muted-foreground">
              /{{ MAX_ACTIVE_MATCHES }}
            </span>
          </p>
          <p class="mt-0.5 text-[11px] text-muted-foreground">Active slots</p>
        </div>
      </section>

      <!-- 3. Streamlined Quick Navigation -->
      <nav aria-label="Profile shortcuts" class="surface-card divide-y divide-border overflow-hidden">
        <NuxtLink
          to="/pair"
          class="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-emerald-500">
            <MessageCircle class="size-4" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">Link Another Device</span>
            <span class="block text-xs text-muted-foreground">
              Sync your chats, pending requests &amp; contacts across devices
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </NuxtLink>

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

      <!-- 4. Optional Cloud Sync & Account Profile -->
      <section
        v-if="authReady && !authed"
        class="surface-card p-4 flex items-center justify-between gap-3"
      >
        <div class="min-w-0">
          <p class="text-sm font-semibold text-foreground">Cloud Sync (Optional)</p>
          <p class="text-xs text-muted-foreground">
            Sign in only if you want to back up chats &amp; profile across devices.
          </p>
        </div>
        <NuxtLink
          :to="{ path: '/auth', query: { next: '/profile' } }"
          class="theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-2 border border-border px-3.5 text-xs font-semibold text-foreground hover:bg-surface-2/80"
        >
          <Cloud class="size-3.5 text-primary" aria-hidden="true" />
          <span>Sign in</span>
        </NuxtLink>
      </section>

      <section v-if="authed" class="surface-card overflow-hidden">
        <button
          type="button"
          class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
          @click="showCloudProfile = !showCloudProfile"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <ShieldCheck class="size-4 text-emerald-500 shrink-0" aria-hidden="true" />
              <span class="text-sm font-semibold text-foreground">Cloud-Synced Profile</span>
            </div>
            <p class="truncate text-xs text-muted-foreground">
              {{ email || "Account linked" }} · {{ firstName || "Set display name & interests" }}
            </p>
          </div>
          <ChevronUp v-if="showCloudProfile" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <ChevronDown v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>

        <div v-if="showCloudProfile" class="border-t border-border p-4 space-y-4">
          <div class="flex items-center gap-4">
            <div class="relative shrink-0">
              <img
                v-if="avatarMode === 'cartoon' ? cartoonUrl : photoUrl"
                :src="(avatarMode === 'cartoon' ? cartoonUrl : photoUrl) || ''"
                alt="Synced profile avatar"
                class="size-18 rounded-2xl object-cover border border-border"
              />
              <CartoonAvatar
                v-else
                :seed="identity?.avatarSeed || deviceId || firstName || 'matchbox'"
                :size="72"
                :config="identity?.avatarConfig"
                :image-url="identity?.avatarDataUrl"
              />
              <button
                type="button"
                :disabled="uploadingPhoto"
                class="absolute -bottom-1 -right-1 size-7 rounded-full bg-primary text-primary-foreground grid place-items-center border-2 border-surface shadow-sm"
                aria-label="Upload cloud photo"
                @click="fileRef?.click()"
              >
                <Loader2 v-if="uploadingPhoto" class="size-3.5 animate-spin" />
                <Camera v-else class="size-3.5" />
              </button>
              <input ref="fileRef" type="file" accept="image/*" hidden @change="onFileChange" />
            </div>
            <p class="text-xs text-muted-foreground leading-relaxed">
              Optional details stored with your signed-in account for cross-device sync.
            </p>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              :class="[
                'min-h-10 rounded-xl text-xs font-semibold transition-colors',
                avatarMode === 'photo'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface-2 border border-border text-muted-foreground',
              ]"
              @click="avatarMode = 'photo'"
            >
              Real photo
            </button>
            <button
              type="button"
              :disabled="!cartoonUrl"
              :class="[
                'min-h-10 rounded-xl text-xs font-semibold transition-colors disabled:opacity-40',
                avatarMode === 'cartoon'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface-2 border border-border text-muted-foreground',
              ]"
              @click="cartoonUrl && (avatarMode = 'cartoon')"
            >
              Cartoon
            </button>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                First name
              </label>
              <input
                v-model="firstName"
                type="text"
                maxlength="40"
                class="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
            </div>
            <div>
              <label class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
                Age (optional)
              </label>
              <input
                type="number"
                min="18"
                max="120"
                :value="age"
                class="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                @input="age = parseInt(($event.target as HTMLInputElement).value || '18', 10)"
              />
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
              Gender (optional)
            </label>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="g in GENDER_OPTIONS"
                :key="g.v"
                type="button"
                :class="[
                  'min-h-9 rounded-xl text-xs font-medium transition-colors',
                  gender === g.v
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-surface-2 border border-border text-muted-foreground',
                ]"
                @click="gender = gender === g.v ? '' : g.v"
              >
                {{ g.l }}
              </button>
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
              About you (optional)
            </label>
            <textarea
              v-model="bio"
              maxlength="300"
              rows="2"
              placeholder="Here for the music, bad at small talk."
              class="w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <p class="text-[11px] text-muted-foreground text-right">{{ bio.length }}/300</p>
          </div>

          <div>
            <label class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-1">
              Interests (up to 8)
            </label>
            <div v-if="interests.length > 0" class="flex flex-wrap gap-1.5 mb-2">
              <button
                v-for="it in interests"
                :key="it"
                type="button"
                class="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                @click="interests = interests.filter((x) => x !== it)"
              >
                {{ it }} ×
              </button>
            </div>
            <div class="flex gap-2">
              <input
                v-model="interestDraft"
                type="text"
                maxlength="24"
                placeholder="Techno, ramen, climbing…"
                class="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                @keydown.enter.prevent="addInterest"
              />
              <button
                type="button"
                class="rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold text-foreground"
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
              class="flex-1 min-h-11 rounded-xl bg-primary font-display text-sm font-semibold text-primary-foreground disabled:opacity-60"
              @click="handleSaveCloudProfile"
            >
              {{ savingCloud ? "Saving…" : "Save cloud profile" }}
            </button>
            <button
              type="button"
              class="min-h-11 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
              @click="handleSignOut"
            >
              <LogOut class="size-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </section>

      <!-- 5. Optional Multi-Device Backup -->
      <section class="surface-card overflow-hidden">
        <button
          type="button"
          class="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2"
          @click="showRecovery = !showRecovery"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold">Multi-Device Recovery</span>
              <span class="text-[11px] font-semibold uppercase text-emerald-500">Optional</span>
            </div>
            <p class="truncate text-xs text-muted-foreground">
              {{
                identity?.recoveryEmail
                  ? `Linked to ${identity.recoveryEmail}`
                  : "No email linked · stored on this device only"
              }}
            </p>
          </div>
          <ChevronUp v-if="showRecovery" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <ChevronDown v-else class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>

        <div v-if="showRecovery" class="border-t border-border p-4 space-y-3">
          <p class="text-xs text-muted-foreground leading-relaxed">
            Optional email backup enables verified media unlocking and cross-device recovery. It is
            never shown to other users.
          </p>
          <RecoverySetup :email="identity?.recoveryEmail" @save="handleRecoverySave" />
        </div>
      </section>
    </div>

    <!-- Avatar Studio Sheet -->
    <AvatarEditorSheet
      v-if="identity"
      :open="avatarEditorOpen"
      :identity="identity"
      :initial-fuzz="identity.anonymity ?? state.presence.anonymity"
      @close="avatarEditorOpen = false"
      @save="handleAvatarSave"
    />

    <!-- Personal Add-Me Contact QR Sheet -->
    <div v-if="qrOpen" class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        class="absolute inset-0 bg-black/75 backdrop-blur-sm"
        aria-hidden="true"
        @click="qrOpen = false"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your Personal Contact QR"
        class="animate-rise relative w-full max-w-sm rounded-t-3xl border border-border bg-card text-card-foreground p-6 text-center shadow-lift sm:rounded-3xl space-y-4"
      >
        <button
          type="button"
          aria-label="Close"
          class="theme-motion absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="qrOpen = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
        <div class="space-y-1">
          <h2 class="font-display text-lg font-bold">Scan to Add Me</h2>
          <p class="text-xs text-muted-foreground">
            Let someone scan this in person with Matchbox Scan or their phone camera.
          </p>
        </div>
        <MyContactCode embedded />
      </div>
    </div>
  </AppShell>
</template>
