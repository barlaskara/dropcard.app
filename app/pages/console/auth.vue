<script setup lang="ts">
import { onMounted, ref } from "vue";
import { normalizeAndValidateBusinessEmail } from "@dropnote/contracts";
import { Fingerprint, Loader2, Mail, Monitor, Moon, ShieldAlert, ShieldCheck, Sun } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";
import { useConsoleTheme } from "~/composables/useConsoleTheme";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "Console Sign In — DropNote",
  robots: "noindex",
});

const email = ref("");
const otpCode = ref("");
const otpSent = ref(false);
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);

async function checkSession() {
  try {
    const sess = await apiClient.console.session();
    if (sess.authenticated) {
      await navigateTo("/console", { replace: true });
    }
  } catch {
    // ignore
  }
}

async function sendOtp() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  const check = normalizeAndValidateBusinessEmail(email.value);
  if (!check.ok) {
    err.value = check.message;
    return;
  }

  busy.value = true;
  try {
    const res = await consoleAuthClient.sendEmailOtp({ email: check.canonicalEmail });
    if (res.error) throw new Error(res.error.message);
    otpSent.value = true;
    info.value = `6-digit operator code sent to ${check.canonicalEmail}.`;
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Console sign-in denied.");
  } finally {
    busy.value = false;
  }
}

async function verifyOtp() {
  if (busy.value) return;
  err.value = null;
  const check = normalizeAndValidateBusinessEmail(email.value);
  if (!check.ok) {
    err.value = check.message;
    return;
  }
  if (!/^\d{6}$/.test(otpCode.value.trim())) {
    err.value = "Enter the 6-digit operator code.";
    return;
  }

  busy.value = true;
  try {
    const res = await consoleAuthClient.verifyEmailOtp({
      email: check.canonicalEmail,
      otp: otpCode.value.trim(),
    });
    if (res.error) throw new Error(res.error.message);
    toast.success("Signed in to DropNote Admin Console.");
    await navigateTo("/console", { replace: true });
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Verification failed.");
  } finally {
    busy.value = false;
  }
}

async function signInPasskey() {
  if (busy.value) return;
  err.value = null;
  busy.value = true;
  try {
    const res = await consoleAuthClient.signInWithPasskey();
    if (res.error) throw new Error(res.error.message);
    toast.success("Signed in with Console Passkey.");
    await navigateTo("/console", { replace: true });
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Console Passkey sign-in failed.");
  } finally {
    busy.value = false;
  }
}

const { preference, initConsoleTheme, setConsoleTheme } = useConsoleTheme();

onMounted(() => {
  initConsoleTheme();
  void checkSession();
});
</script>

<template>
  <div class="min-h-screen bg-background text-foreground">
    <div class="mx-auto flex max-w-md justify-end px-5 pt-4">
      <div
        role="group"
        aria-label="Console theme"
        class="inline-grid grid-cols-3 gap-1 rounded-lg border border-border bg-card p-0.5 text-[11px]"
      >
        <button
          v-for="opt in [
            { id: 'system', label: 'Sys', icon: Monitor },
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'dark', label: 'Dark', icon: Moon },
          ]"
          :key="opt.id"
          type="button"
          :aria-pressed="preference === opt.id"
          :class="
            cn(
              'flex items-center justify-center gap-1 rounded-md px-2 py-1 font-medium',
              preference === opt.id
                ? 'bg-secondary text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="setConsoleTheme(opt.id as 'system' | 'light' | 'dark')"
        >
          <component :is="opt.icon" class="size-3" aria-hidden="true" />
          <span>{{ opt.label }}</span>
        </button>
      </div>
    </div>
  <main class="mx-auto max-w-md px-5 py-8">
    <header class="mb-6 space-y-2">
      <p class="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.2em] text-primary">
        <ShieldAlert class="size-3.5" aria-hidden="true" />
        <span>DropNote Console</span>
      </p>
      <h1 class="font-display text-3xl font-bold text-foreground">Platform Operator Sign In</h1>
      <p class="text-xs leading-relaxed text-muted-foreground">
        Restricted strictly to authorized DropNote operators. Passwordless Email OTP + Passkey only.
      </p>
    </header>

    <div class="surface-card space-y-4 p-5">
      <p
        v-if="err"
        class="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>
      <p
        v-if="info"
        class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
      >
        {{ info }}
      </p>

      <div class="space-y-3">
        <div class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="console-email">Operator email</label>
          <input
            id="console-email"
            v-model="email"
            type="email"
            placeholder="admin@dropnote.ch"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
        </div>

        <div v-if="otpSent" class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="console-otp">6-digit code</label>
          <input
            id="console-otp"
            v-model="otpCode"
            maxlength="6"
            inputmode="numeric"
            placeholder="123456"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm tracking-widest outline-none focus-visible:border-ring"
          />
        </div>

        <button
          v-if="!otpSent"
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
          @click="sendOtp"
        >
          <Loader2 v-if="busy" class="size-4 animate-spin" aria-hidden="true" />
          <Mail v-else class="size-4" aria-hidden="true" />
          <span>Request Operator Code</span>
        </button>

        <button
          v-else
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
          @click="verifyOtp"
        >
          <Loader2 v-if="busy" class="size-4 animate-spin" aria-hidden="true" />
          <ShieldCheck v-else class="size-4" aria-hidden="true" />
          <span>Verify &amp; Enter Console</span>
        </button>
      </div>

      <div class="border-t border-border pt-3">
        <button
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
          @click="signInPasskey"
        >
          <Fingerprint class="size-4 text-primary" aria-hidden="true" />
          <span>Sign in with Console Passkey</span>
        </button>
      </div>
    </div>
  </main>
  </div>
</template>
