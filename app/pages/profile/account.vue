<script setup lang="ts">
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
  WifiOff,
} from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import { useAuthed } from "~/composables/useAuthed";
import {
  rotateDeviceIdentity,
  setManualAuthTransition,
  useDeviceIdentity,
} from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useSignOut } from "~/composables/useSignOut";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { getSupabaseClient } from "~/utils/supabase";
import { wipeAllDeviceData } from "~/utils/wipe-device";

useSeoMeta({
  title: "Account — DropNote",
  description:
    "Manage your verified email, set or change your account password, sign out, or permanently delete your DropNote account or anonymous device data.",
  ogTitle: "Account — DropNote",
  ogDescription: "Email sign-in, password management, and account deletion on dropnote.ch.",
});

const { authed, session, ready: authReady } = useAuthed();
const { anonSupported } = useDeviceIdentity();
const isOnline = useOnlineStatus();
const { signingOut, signOutStage, signOut } = useSignOut();

const email = ref("");
const hasPassword = ref(false);
const showPasswordSection = ref(false);
const currentPassword = ref("");
const newPassword = ref("");
const confirmNewPassword = ref("");
const showPasswordInputs = ref(false);
const savingPassword = ref(false);
const passwordError = ref<string | null>(null);

const deleteAccountOpen = ref(false);
const deleteConfirmText = ref("");
const deletingAccount = ref(false);
const deleteAccountError = ref<string | null>(null);

watch(
  [authed, signingOut],
  ([isAuthed, isSigningOut]) => {
    if (!isAuthed) {
      if (isSigningOut) return;
      email.value = "";
      hasPassword.value = false;
      return;
    }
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

async function handleSignOut() {
  if (signingOut.value || deletingAccount.value) return;
  try {
    await signOut();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not sign out right now."));
  } finally {
    email.value = "";
    hasPassword.value = false;
  }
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
    passwordError.value = sanitizeErrorMessage(e, "Could not update password.");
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
      await apiPost("/api/account/delete", {
        confirm: "DELETE",
        anonToken: getAnonToken() || undefined,
      });
    } else if (isOnline.value) {
      await apiPost("/api/device/delete", {
        confirm: "DELETE",
        anonToken: getAnonToken() || undefined,
      });
    }

    await runInNuxtContext(() => wipeAllDeviceData(), nuxtApp);
    deleteAccountOpen.value = false;
    email.value = "";
    hasPassword.value = false;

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
    subtitle="Email, password & account deletion"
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
              ? "You're offline — updating your password or permanently deleting your account requires an internet connection."
              : "You're offline — signing in requires a connection, though you can still clear local browser data below."
          }}
        </p>
      </div>

      <!-- Signed-out view: compact Sign in card + clear explanation -->
      <section v-if="!authed && !signingOut" class="surface-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <Mail class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span class="text-sm font-semibold text-foreground">Anonymous device mode</span>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            Sign in with your email to sync chats across devices, set a password, or manage your email account.
          </p>
        </div>

        <NuxtLink
          :to="{ path: '/auth', query: { next: '/profile/account' } }"
          class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
        >
          <Mail class="size-3.5" aria-hidden="true" />
          <span>Sign in</span>
        </NuxtLink>
      </section>

      <template v-else>
        <!-- 1. Signed-In Email & Sign Out -->
        <section class="surface-card space-y-3 p-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-2">
                <ShieldCheck class="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <span class="text-sm font-semibold text-foreground">Email-backed account</span>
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
              class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-semibold text-foreground hover:bg-surface-2/80 disabled:cursor-wait disabled:opacity-75"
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
            {{
              anonSupported
                ? "Signing out — please wait while we detach this browser and rotate your anonymous device…"
                : "Signing out — please wait while we detach this browser…"
            }}
          </p>
        </section>

        <!-- 2. Set / Change Password (Collapsible Dropdown) -->
        <section :class="['surface-card overflow-hidden transition-opacity', signingOut ? 'pointer-events-none opacity-60' : '']">
          <button
            type="button"
            :aria-expanded="showPasswordSection"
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
                for="account-current-password"
                class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                Current password
              </label>
              <input
                id="account-current-password"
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
                for="account-new-password"
                class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                {{ hasPassword ? "New password" : "Password" }}
              </label>
              <div class="relative">
                <input
                  id="account-new-password"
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
                for="account-confirm-password"
                class="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                Confirm {{ hasPassword ? "new " : "" }}password
              </label>
              <input
                id="account-confirm-password"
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
        </section>
      </template>

      <!-- 3. Delete Account / Anonymous Device Danger Zone (always visible) -->
      <section :class="['surface-card flex flex-wrap items-center justify-between gap-3 border-destructive/30 bg-destructive/5 p-5 transition-opacity', signingOut ? 'pointer-events-none opacity-60' : '']">
        <div class="min-w-0 flex-1 space-y-1">
          <p class="text-sm font-semibold text-destructive">Delete account &amp; all data</p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            <template v-if="authed">
              Permanently deletes your account, chats, contacts, Notes, hosted Spaces, and all on-device data.
            </template>
            <template v-else>
              Deletes this anonymous browser identity and its local chats, contacts, Notes, and cache. Signing out already switched you to a fresh anonymous identity, so any email-backed account, chats, and contacts stay safe on the server.
            </template>
          </p>
        </div>
        <button
          type="button"
          :disabled="signingOut || deletingAccount"
          class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-xs font-semibold text-destructive hover:bg-destructive/25 disabled:opacity-50"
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
        <li>• Your Supabase account, email login &amp; Radar profile</li>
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
