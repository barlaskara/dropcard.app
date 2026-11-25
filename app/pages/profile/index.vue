<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { toast } from "vue-sonner";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCog,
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
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useSignOut } from "~/composables/useSignOut";
import { getSupabaseClient } from "~/utils/supabase";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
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
  title: "Profile & Identity — DropNote",
  description:
    "Your anonymous on-device identity, unified Avatar Studio, personal add-me QR, Hi & Direct Message balances, and profile hubs on dropnote.ch.",
  ogTitle: "Profile & Identity — DropNote",
  ogDescription: "Anonymous on-device identity, unified Avatar Studio, and profile settings.",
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
const { anonSupported } = useDeviceIdentity();
const { signingOut, signOutStage, signOut } = useSignOut();

const avatarEditorOpen = ref(false);
const qrOpen = ref(false);
const showKeyDetails = ref(false);

const email = ref("");
const firstName = ref("");
const ageInput = ref<string>("");
const photoUrl = ref<string | null>(null);
const avatarMode = ref<"photo" | "cartoon">("cartoon");
const gender = ref<"" | GenderOption>("");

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

const radarSummaryLine = computed(() => {
  if (!authed.value) return "Sign in to customize your Radar discovery card";
  const parts: string[] = [];
  if (firstName.value.trim()) parts.push(firstName.value.trim());
  if (ageInput.value.trim()) parts.push(ageInput.value.trim());
  if (gender.value) parts.push(GENDER_LABELS[gender.value]);
  return parts.length > 0
    ? `${parts.join(", ")} · Name, age, bio & interests`
    : "Name, age, gender, bio & interests on Radar";
});

watch(
  [authed, signingOut],
  ([isAuthed, isSigningOut]) => {
    if (!isAuthed) {
      if (isSigningOut) return;
      email.value = "";
      firstName.value = "";
      ageInput.value = "";
      photoUrl.value = null;
      avatarMode.value = "cartoon";
      gender.value = "";
      return;
    }
    apiPost<{
      first_name: string | null;
      age: number | null;
      photo_url: string | null;
      avatar_mode: "photo" | "cartoon";
      avatar_config: AvatarCustomConfig | null;
      anonymity: number;
      gender: GenderOption | null;
      balance?: RadarBalance;
    }>("/api/profile/get", {})
      .then((p) => {
        if (!p) return;
        firstName.value = p.first_name ?? "";
        ageInput.value = typeof p.age === "number" ? String(p.age) : "";
        photoUrl.value = p.photo_url ?? null;
        avatarMode.value = p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon";
        gender.value = p.gender ?? "";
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
      })
      .catch(() => {
        email.value = session.value?.user?.email ?? "";
      });
  },
  { immediate: true },
);

function copyHandle() {
  if (!identity.value?.id) return;
  void copyText(identity.value.id, "Identity handle copied");
}

async function handleSignOut() {
  if (signingOut.value) return;
  try {
    await signOut();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not sign out right now."));
  } finally {
    email.value = "";
    firstName.value = "";
    ageInput.value = "";
    photoUrl.value = null;
    avatarMode.value = "cartoon";
    gender.value = "";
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
    :subtitle="
      signingOut
        ? signOutStage || 'Signing out…'
        : authed && email
          ? `Signed in · ${email}`
          : anonSupported
            ? 'Anonymous · On this device'
            : 'Email sign-in required on this browser'
    "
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
                v-if="signingOut"
                class="inline-flex items-center gap-1 font-medium text-primary"
              >
                <Loader2 class="size-3 animate-spin" aria-hidden="true" />
                {{ signOutStage || "Signing out…" }}
              </span>
              <span
                v-else-if="authed"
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
                {{
                  authed || signingOut
                    ? "Email-backed · Multi-device"
                    : "Anonymous · This device only"
                }}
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

      <!-- 3. Anonymous Sign-In Prompt -->
      <section v-if="authReady && !authed && !signingOut" class="surface-card space-y-3 p-5">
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

      <!-- 4. Dedicated Profile Section Routes -->
      <nav
        aria-label="Profile sections"
        :class="[
          'surface-card divide-y divide-border overflow-hidden transition-opacity',
          signingOut ? 'pointer-events-none opacity-60' : '',
        ]"
      >
        <NuxtLink
          to="/profile/radar"
          class="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-primary">
            <Sparkles class="size-4" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-foreground">Radar Profile</span>
            <span class="block truncate text-xs text-muted-foreground">
              {{ radarSummaryLine }}
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </NuxtLink>

        <NuxtLink
          to="/profile/account"
          class="theme-motion flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-primary">
            <UserCog class="size-4" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-foreground">Account</span>
            <span class="block truncate text-xs text-muted-foreground">
              {{
                authed || signingOut
                  ? `${email || "Email verified"} · Password, sign out & delete account`
                  : "Sign in or delete anonymous device & local data"
              }}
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
            <span class="block text-sm font-semibold text-foreground">Settings &amp; Safety</span>
            <span class="block truncate text-xs text-muted-foreground">
              Blocked contacts, themes &amp; privacy architecture
            </span>
          </span>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </NuxtLink>
      </nav>

      <div :class="['space-y-3 transition-opacity', signingOut ? 'pointer-events-none opacity-60' : '']">
        <PWAInstallButton variant="card" />
        <PushNotificationsCard variant="card" />
      </div>

      <div v-if="authed || signingOut" class="space-y-2">
        <button
          type="button"
          :disabled="signingOut"
          :aria-busy="signingOut"
          class="surface-card theme-motion flex min-h-12 w-full items-center justify-center gap-2 text-xs font-semibold text-foreground hover:border-primary/40 disabled:cursor-wait disabled:opacity-80"
          @click="handleSignOut"
        >
          <Loader2 v-if="signingOut" class="size-4 animate-spin text-primary" aria-hidden="true" />
          <LogOut v-else class="size-4 text-muted-foreground" aria-hidden="true" />
          <span>{{ signingOut ? signOutStage || "Signing out…" : "Sign out" }}</span>
        </button>
        <p
          v-if="signingOut"
          role="status"
          aria-live="polite"
          class="text-center text-[11px] text-muted-foreground"
        >
          {{
            anonSupported
              ? "Please wait while we detach this browser and prepare a fresh anonymous identity…"
              : "Please wait while we detach this browser and sign you out…"
          }}
        </p>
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
          Let someone scan this in person with DropNote Scan or their phone camera.
        </p>
      </div>
      <MyContactCode embedded />
    </BaseModal>
  </AppShell>
</template>
