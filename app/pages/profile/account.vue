<script setup lang="ts">
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import type { AuthPasskeySummaryDto } from "@dropnote/contracts";
import {
  AlertTriangle,
  Check,
  Fingerprint,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Radio,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from "lucide-vue-next";
import { PASSKEY_NAME_MAX_LENGTH } from "@dropnote/contracts";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import {
  authClient,
  clearDevicePasskeyPresent,
  extractPasskeyIdFromResult,
  getDevicePasskeyState,
  isAlreadyRegisteredPasskeyError,
  isWebAuthnPasskeySupported,
  markDevicePasskeyPresent,
} from "~/adapters/web/authClient";
import { apiClient } from "~/adapters/web/apiClient";
import {
  fetchProfileCached,
  invalidateCachedProfile,
} from "~/features/profile/useCachedProfile";
import { refreshAuthSession, setUserRadarEnabled, useAuthed } from "~/composables/useAuthed";
import {
  rotateDeviceIdentity,
  setManualAuthTransition,
} from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useSignOut } from "~/composables/useSignOut";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { isFreshSessionRequiredError, sanitizeErrorMessage } from "~/utils/sanitize-error";
import { wipeAllDeviceData } from "~/utils/wipe-device";

useSeoMeta({
  title: "Account — DropNote",
  description:
    "Manage your verified email, on-device Passkeys, recovery options, sign out, or permanently delete your DropNote account or anonymous device data.",
  ogTitle: "Account — DropNote",
  ogDescription: "Passkeys, email verification, and account deletion on dropnote.ch.",
});

const { authed, session, ready: authReady, canAccessRadarSpaces, userRadarEnabled } = useAuthed();
const isOnline = useOnlineStatus();
const { signingOut, signOutStage, signOut } = useSignOut();

const FRESH_SESSION_PASSKEY_MSG =
  "For your security, adding a new Passkey requires a recent sign-in (within the last 24 hours). Sign out and sign back in with your email's 6-digit code or an existing Passkey, then return here to add it.";

const email = ref("");
const passkeys = ref<AuthPasskeySummaryDto[]>([]);
const loadingPasskeys = ref(false);
const passkeyBusy = ref(false);
const passkeyError = ref<string | null>(null);
const passkeyRequiresFreshSession = ref(false);
const passkeySupported = ref(false);
const hasPasskeyOnThisDevice = ref(false);
const emailRemindersEnabled = ref(true);
const emailRemindersLoading = ref(false);
const emailRemindersBusy = ref(false);
const radarToggleBusy = ref(false);

const deleteAccountOpen = ref(false);
const deleteConfirmText = ref("");
const deletingAccount = ref(false);
const deleteAccountError = ref<string | null>(null);
const renamingPasskeyId = ref<string | null>(null);
const renamePasskeyDraft = ref("");

function startRenamePasskey(pk: AuthPasskeySummaryDto) {
  renamingPasskeyId.value = pk.id;
  renamePasskeyDraft.value = pk.name || "";
}

function cancelRenamePasskey() {
  renamingPasskeyId.value = null;
  renamePasskeyDraft.value = "";
}

async function handleRenamePasskey(id: string) {
  const nextName = renamePasskeyDraft.value.trim();
  if (!nextName || passkeyBusy.value || !isOnline.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  passkeyRequiresFreshSession.value = false;
  try {
    const res = await authClient.updatePasskey(id, nextName);
    if (res.error) {
      throw new Error(res.error.message);
    }
    const savedName = res.data?.passkey?.name ?? nextName;
    passkeys.value = passkeys.value.map((p) => (p.id === id ? { ...p, name: savedName } : p));
    renamingPasskeyId.value = null;
    renamePasskeyDraft.value = "";
    toast.success("Passkey renamed");
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not rename Passkey.");
  } finally {
    passkeyBusy.value = false;
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "Recently added";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "Recently added";
  }
}

function syncDevicePasskeyState() {
  const userId = session.value?.user?.id ?? null;
  if (!userId || passkeys.value.length === 0) {
    if (userId) clearDevicePasskeyPresent(userId);
    hasPasskeyOnThisDevice.value = false;
    return;
  }
  const local = getDevicePasskeyState(userId);
  if (local.passkeyId && !passkeys.value.some((p) => p.id === local.passkeyId)) {
    clearDevicePasskeyPresent(userId);
    hasPasskeyOnThisDevice.value = false;
    return;
  }
  hasPasskeyOnThisDevice.value = local.present;
}

async function loadPasskeys() {
  if (!authed.value || !isOnline.value) return;
  loadingPasskeys.value = true;
  passkeyError.value = null;
  passkeyRequiresFreshSession.value = false;
  try {
    const res = await authClient.listPasskeys();
    if (res.error) {
      throw new Error(res.error.message);
    }
    passkeys.value = res.data ?? [];
    syncDevicePasskeyState();
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not load passkeys.");
  } finally {
    loadingPasskeys.value = false;
  }
}

async function loadEmailRemindersPref() {
  if (!authed.value || !isOnline.value) return;
  emailRemindersLoading.value = true;
  try {
    const profile = await fetchProfileCached();
    emailRemindersEnabled.value = profile.email_reminders_enabled !== false;
  } catch {
    // non-fatal
  } finally {
    emailRemindersLoading.value = false;
  }
}

async function handleToggleEmailReminders() {
  if (emailRemindersBusy.value || !isOnline.value) return;
  const nextVal = !emailRemindersEnabled.value;
  emailRemindersBusy.value = true;
  try {
    await apiClient.profile.update({ emailRemindersEnabled: nextVal });
    invalidateCachedProfile();
    emailRemindersEnabled.value = nextVal;
    toast.success(
      nextVal
        ? "Unread email reminders enabled."
        : "Unread email reminders paused.",
    );
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update email reminder setting."));
  } finally {
    emailRemindersBusy.value = false;
  }
}

async function handleToggleRadar() {
  if (radarToggleBusy.value || !isOnline.value) return;
  radarToggleBusy.value = true;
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
    radarToggleBusy.value = false;
  }
}

watch(
  [authed, signingOut, () => session.value?.user?.email ?? ""],
  async ([isAuthed, isSigningOut, sessEmail]) => {
    if (!isAuthed) {
      if (isSigningOut) return;
      email.value = "";
      passkeys.value = [];
      passkeyError.value = null;
      passkeyRequiresFreshSession.value = false;
      emailRemindersEnabled.value = true;
      return;
    }
    email.value = sessEmail;
    passkeySupported.value = isWebAuthnPasskeySupported();
    await Promise.all([loadPasskeys(), loadEmailRemindersPref()]);
  },
  { immediate: true },
);

async function handleSignOut() {
  if (signingOut.value || deletingAccount.value) return;
  try {
    await signOut();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not sign out right now."));
  } finally {
    email.value = "";
    passkeys.value = [];
  }
}

async function handleReauthenticateForPasskey() {
  if (signingOut.value || deletingAccount.value || !isOnline.value) return;
  try {
    await signOut({
      reasonToast: "Signed out — sign back in to add a new Passkey.",
      redirectTo: "/auth?next=%2Fprofile%2Faccount",
    });
    passkeyError.value = null;
    passkeyRequiresFreshSession.value = false;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not sign out right now."));
  }
}

async function handleAddPasskey() {
  if (passkeyBusy.value || !isOnline.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  passkeyRequiresFreshSession.value = false;
  const userId = session.value?.user?.id ?? null;
  try {
    const res = await authClient.addPasskey();
    if (res.error) {
      if (isAlreadyRegisteredPasskeyError(res.error)) {
        if (userId) markDevicePasskeyPresent(userId);
        hasPasskeyOnThisDevice.value = true;
        passkeyError.value = null;
        toast.info("This device already has an active Passkey for your account.");
        return;
      }
      if (isFreshSessionRequiredError(res.error)) {
        passkeyRequiresFreshSession.value = true;
        passkeyError.value = FRESH_SESSION_PASSKEY_MSG;
        return;
      }
      throw new Error(res.error.message);
    }
    const createdId = extractPasskeyIdFromResult(res.data);
    if (userId) {
      markDevicePasskeyPresent(userId, createdId);
      hasPasskeyOnThisDevice.value = true;
    }
    toast.success("Passkey added for this device");
    await Promise.all([loadPasskeys(), refreshAuthSession(true)]);
  } catch (e) {
    if (isAlreadyRegisteredPasskeyError(e)) {
      if (userId) markDevicePasskeyPresent(userId);
      hasPasskeyOnThisDevice.value = true;
      passkeyError.value = null;
      toast.info("This device already has an active Passkey for your account.");
      return;
    }
    if (isFreshSessionRequiredError(e)) {
      passkeyRequiresFreshSession.value = true;
      passkeyError.value = FRESH_SESSION_PASSKEY_MSG;
      return;
    }
    passkeyError.value = sanitizeErrorMessage(e, "Could not add Passkey right now.");
  } finally {
    passkeyBusy.value = false;
  }
}

async function handleDeletePasskey(id: string) {
  if (passkeyBusy.value || !isOnline.value) return;
  passkeyBusy.value = true;
  passkeyError.value = null;
  passkeyRequiresFreshSession.value = false;
  const userId = session.value?.user?.id ?? null;
  try {
    const res = await authClient.deletePasskey(id);
    if (res.error) {
      throw new Error(res.error.message);
    }
    passkeys.value = passkeys.value.filter((p) => p.id !== id);
    if (userId) {
      const local = getDevicePasskeyState(userId);
      if (passkeys.value.length === 0 || !local.passkeyId || local.passkeyId === id) {
        clearDevicePasskeyPresent(userId);
        hasPasskeyOnThisDevice.value = false;
      }
    }
    await refreshAuthSession(true);
    toast.success("Passkey removed");
  } catch (e) {
    passkeyError.value = sanitizeErrorMessage(e, "Could not remove Passkey.");
  } finally {
    passkeyBusy.value = false;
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
    deleteAccountError.value = "Type DELETE to confirm permanent deletion.";
    return;
  }

  deletingAccount.value = true;
  deleteAccountError.value = null;
  const nuxtApp = getActiveNuxtApp();
  setManualAuthTransition(true);
  try {
    const wasAuthed = authed.value;
    if (wasAuthed) {
      await apiClient.identity.deleteAccount({
        confirm: "DELETE",
      });
    } else if (isOnline.value) {
      await apiClient.identity.deleteDevice({
        confirm: "DELETE",
      });
    }

    await runInNuxtContext(() => wipeAllDeviceData(), nuxtApp);
    deleteAccountOpen.value = false;
    email.value = "";
    passkeys.value = [];

    toast.success(
      wasAuthed
        ? "Your account and all data have been permanently deleted."
        : "Your anonymous device data and browser cache have been deleted.",
    );
    await safeNavigateTo("/", undefined, nuxtApp);
    void runInNuxtContext(() => rotateDeviceIdentity(), nuxtApp).catch(() => {});
  } catch (e) {
    deleteAccountError.value = sanitizeErrorMessage(
      e,
      authed.value
        ? "Could not delete account. Please try again."
        : "Could not delete anonymous device data. Please try again.",
    );
  } finally {
    deletingAccount.value = false;
    setManualAuthTransition(false);
  }
}
</script>

<template>
  <AppShell
    title="Account"
    subtitle="Passkeys, recovery email & deletion"
    :back="{ to: '/profile', label: 'Profile' }"
  >
    <div
      v-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <div v-else class="space-y-4">
      <div
        v-if="!isOnline"
        class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
      >
        <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
        <p class="leading-relaxed">
          {{
            authed
              ? "You're offline — managing passkeys or permanently deleting your account requires an internet connection."
              : "You're offline — signing in requires a connection, though you can still clear local browser data below."
          }}
        </p>
      </div>

      <!-- Signed-out view -->
      <section
        v-if="!authed && !signingOut"
        class="surface-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <Mail class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span class="text-sm font-semibold text-foreground">Anonymous device mode</span>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            {{
              canAccessRadarSpaces
                ? "Sign in with a Passkey or trusted email code to sync chats across devices and unlock Spaces."
                : "Sign in with a Passkey or trusted email code to sync chats across devices and drop Notes or AirNotes."
            }}
          </p>
        </div>

        <NuxtLink
          :to="{ path: '/auth', query: { next: '/profile/account' } }"
          class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft sm:self-auto"
        >
          <Mail class="size-3.5" aria-hidden="true" />
          <span>Sign in</span>
        </NuxtLink>
      </section>

      <template v-else>
        <!-- 1. Signed-In Email & Sign Out -->
        <section class="surface-card space-y-3 p-5">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-2">
                <ShieldCheck class="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <span class="text-sm font-semibold text-foreground">Verified passwordless account</span>
              </div>
              <p class="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                <Mail class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ email || "Email verified" }}</span>
              </p>
            </div>

            <button
              type="button"
              :disabled="signingOut || deletingAccount"
              :aria-busy="signingOut"
              class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-xl border border-border bg-surface-2 px-4 text-xs font-semibold text-foreground hover:bg-surface-2/80 disabled:cursor-wait disabled:opacity-75 sm:self-auto"
              @click="handleSignOut"
            >
              <Loader2 v-if="signingOut" class="size-3.5 animate-spin text-primary" aria-hidden="true" />
              <LogOut v-else class="size-3.5" aria-hidden="true" />
              <span>{{ signingOut ? signOutStage || "Signing out…" : "Sign out" }}</span>
            </button>
          </div>

          <p
            v-if="signingOut"
            role="status"
            aria-live="polite"
            class="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-muted-foreground"
          >
            Signing out — please wait while we detach this browser and rotate your anonymous device…
          </p>
        </section>

        <!-- 2. Passkeys & Account Recovery -->
        <section
          :class="[
            'surface-card space-y-4 p-5 transition-opacity',
            signingOut ? 'pointer-events-none opacity-60' : '',
          ]"
        >
          <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-2">
                <Fingerprint class="size-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 class="text-sm font-semibold text-foreground">Passkeys &amp; Recovery</h2>
              </div>
              <p class="text-xs leading-relaxed text-muted-foreground">
                Sign in with 1-tap biometrics on your device. If you ever lose a device, sign in with your email's 6-digit code, delete the lost passkey below, and register a new one.
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2 sm:shrink-0">
              <span
                v-if="hasPasskeyOnThisDevice && !loadingPasskeys"
                class="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
              >
                <ShieldCheck class="size-3.5" aria-hidden="true" />
                <span>Active on this device</span>
              </span>

              <button
                v-if="passkeySupported && !loadingPasskeys"
                type="button"
                :disabled="passkeyBusy || !isOnline"
                class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-50"
                @click="handleAddPasskey"
              >
                <Plus class="size-3.5" aria-hidden="true" />
                <span>{{ passkeyBusy ? "Adding…" : "Add Passkey / Key" }}</span>
              </button>
            </div>
          </div>

          <p
            v-if="hasPasskeyOnThisDevice"
            class="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-muted-foreground"
          >
            This device already has an active Passkey. You can still add a backup hardware security key or passkey on another device.
          </p>

          <div
            v-if="passkeyError"
            role="alert"
            class="space-y-2.5 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
          >
            <p class="leading-relaxed">{{ passkeyError }}</p>
            <div v-if="passkeyRequiresFreshSession" class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                :disabled="signingOut || deletingAccount || !isOnline"
                class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-destructive/30 bg-background px-3 text-xs font-semibold text-foreground hover:bg-surface-2 disabled:opacity-60"
                @click="handleReauthenticateForPasskey"
              >
                <Loader2 v-if="signingOut" class="size-3.5 animate-spin text-primary" aria-hidden="true" />
                <LogOut v-else class="size-3.5 text-primary" aria-hidden="true" />
                <span>{{ signingOut ? signOutStage || "Signing out…" : "Sign out & sign back in" }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="loadingPasskeys"
            class="flex items-center gap-2 py-2 text-xs text-muted-foreground"
          >
            <Loader2 class="size-3.5 animate-spin text-primary" aria-hidden="true" />
            <span>Loading passkeys…</span>
          </div>

          <div
            v-else-if="passkeys.length === 0"
            class="rounded-xl border border-border bg-surface-2 p-3.5 text-xs text-muted-foreground"
          >
            No Passkeys registered yet. Add one for instant 1-tap login without waiting for email codes.
          </div>

          <ul v-else class="space-y-2">
            <li
              v-for="pk in passkeys"
              :key="pk.id"
              class="rounded-xl border border-border bg-surface-2 px-3.5 py-2.5"
            >
              <form
                v-if="renamingPasskeyId === pk.id"
                class="flex flex-wrap items-center gap-2"
                @submit.prevent="handleRenamePasskey(pk.id)"
              >
                <input
                  v-model="renamePasskeyDraft"
                  type="text"
                  :maxlength="PASSKEY_NAME_MAX_LENGTH"
                  required
                  aria-label="Passkey nickname"
                  class="min-h-9 min-w-[160px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus-visible:border-ring"
                  @keydown.esc.prevent="cancelRenamePasskey"
                />
                <button
                  type="submit"
                  :disabled="passkeyBusy || !isOnline || !renamePasskeyDraft.trim()"
                  class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
                >
                  <Check class="size-3" aria-hidden="true" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  @click="cancelRenamePasskey"
                >
                  <X class="size-3" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </form>
              <div v-else class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-xs font-semibold text-foreground">
                    {{ pk.name || "Device Passkey" }}
                  </p>
                  <p class="text-[11px] text-muted-foreground">
                    {{ pk.backedUp ? "Synced" : "On-device" }} · Added {{ formatDate(pk.createdAt) }}
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    :disabled="passkeyBusy || !isOnline"
                    class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                    @click="startRenamePasskey(pk)"
                  >
                    <Pencil class="size-3" aria-hidden="true" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    :disabled="passkeyBusy || !isOnline"
                    class="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-destructive/25 bg-destructive/10 px-2.5 text-[11px] font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                    @click="handleDeletePasskey(pk.id)"
                  >
                    <Trash2 class="size-3" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <!-- 2b. Unread Email Reminders -->
        <section
          :class="[
            'surface-card flex flex-col gap-3 p-5 transition-opacity sm:flex-row sm:items-center sm:justify-between',
            signingOut ? 'pointer-events-none opacity-60' : '',
          ]"
        >
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-2">
              <Mail class="size-4 shrink-0 text-primary" aria-hidden="true" />
              <h2 class="text-sm font-semibold text-foreground">Unread email reminders</h2>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Get a rare, peer-blind heads-up if you've been inactive for 7 days with unread messages or pending requests. Never includes message text.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="emailRemindersEnabled"
            :disabled="emailRemindersBusy || emailRemindersLoading || !isOnline"
            class="theme-motion inline-flex min-h-10 shrink-0 items-center self-start rounded-xl border border-border px-3.5 text-xs font-semibold disabled:opacity-50 sm:self-auto"
            :class="
              emailRemindersEnabled
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'bg-surface-2 text-muted-foreground'
            "
            @click="handleToggleEmailReminders"
          >
            {{
              emailRemindersBusy
                ? "Saving…"
                : emailRemindersEnabled
                  ? "Enabled"
                  : "Off"
            }}
          </button>
        </section>

        <!-- 2c. Radar Discovery -->
        <section
          v-if="canAccessRadarSpaces"
          :class="[
            'surface-card flex flex-col gap-3 p-5 transition-opacity sm:flex-row sm:items-center sm:justify-between',
            signingOut ? 'pointer-events-none opacity-60' : '',
          ]"
        >
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-2">
              <Radio class="size-4 shrink-0 text-primary" aria-hidden="true" />
              <h2 class="text-sm font-semibold text-foreground">Radar discovery</h2>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Off by default. Turn on Radar to discover nearby people and check into venue Spaces. Turning it off immediately hides you and clears active check-ins.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="userRadarEnabled"
            :disabled="radarToggleBusy || !isOnline"
            class="theme-motion inline-flex min-h-10 shrink-0 items-center self-start rounded-xl border border-border px-3.5 text-xs font-semibold disabled:opacity-50 sm:self-auto"
            :class="
              userRadarEnabled
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'bg-surface-2 text-muted-foreground'
            "
            @click="void handleToggleRadar()"
          >
            {{
              radarToggleBusy
                ? "Saving…"
                : userRadarEnabled
                  ? "Enabled"
                  : "Off"
            }}
          </button>
        </section>
      </template>

      <!-- 3. Delete Account / Anonymous Device Danger Zone (always visible) -->
      <section
        :class="[
          'surface-card flex flex-col gap-3 border-destructive/30 bg-destructive/5 p-5 transition-opacity sm:flex-row sm:items-center sm:justify-between',
          signingOut ? 'pointer-events-none opacity-60' : '',
        ]"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <p class="text-sm font-semibold text-destructive">Delete account &amp; all data</p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            <template v-if="authed">
              Permanently deletes your account, passkeys, chats, contacts, Notes, hosted Spaces, and all on-device data.
            </template>
            <template v-else>
              Deletes this anonymous browser identity and its local chats, contacts, Notes, and cache. Signing out already switched you to a fresh anonymous identity, so any email-backed account, chats, and contacts stay safe on the server.
            </template>
          </p>
        </div>
        <button
          type="button"
          :disabled="signingOut || deletingAccount"
          class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-xs font-semibold text-destructive hover:bg-destructive/25 disabled:opacity-50 sm:self-auto"
          @click="openDeleteAccountModal"
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>{{ authed ? "Delete account" : "Delete device data" }}</span>
        </button>
      </section>
    </div>

    <!-- Permanent Account / Anonymous Device Deletion Confirmation Modal -->
    <BaseModal
      :open="deleteAccountOpen"
      :label="authed ? 'Delete account permanently' : 'Delete anonymous device data permanently'"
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
          <h2 class="font-display text-lg font-bold text-foreground">
            {{ authed ? "Delete your account?" : "Delete anonymous device & data?" }}
          </h2>
          <p class="text-xs leading-relaxed text-muted-foreground">
            {{
              authed
                ? "This action is immediate and permanent. Everything owned by your account will be erased:"
                : "You are currently in anonymous device mode. This permanently deletes all data created under this anonymous browser identity:"
            }}
          </p>
        </div>
      </div>

      <ul
        v-if="authed"
        class="space-y-1 rounded-xl border border-border bg-surface-2 p-3 text-xs text-muted-foreground"
      >
        <li>• Your verified account, Passkeys &amp; Radar profile</li>
        <li>• All chats, messages, and contact requests</li>
        <li>• All dropped Notes &amp; personal QR codes</li>
        <li>• All hosted Spaces (visitors checked out automatically)</li>
        <li>• All local keys, cached chats &amp; state on this device</li>
      </ul>

      <ul
        v-else
        class="space-y-1 rounded-xl border border-border bg-surface-2 p-3 text-xs text-muted-foreground"
      >
        <li>• All anonymous chats, messages, and contact requests on this device</li>
        <li>• All anonymous Notes &amp; personal QR codes linked to this device</li>
        <li>• All browser storage, cached chats, and cryptographic keys</li>
        <li>• Email-backed accounts stay safe — sign in first if you want to permanently delete an email account</li>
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
          <span>
            {{
              deletingAccount
                ? "Deleting everything…"
                : authed
                  ? "Permanently delete account"
                  : "Permanently delete device data"
            }}
          </span>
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
