<script setup lang="ts">
import { onMounted, ref } from "vue";
import { normalizeAndValidateBusinessEmail, type AuthConfigOutput } from "@dropnote/contracts";
import { Building2, Fingerprint, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-vue-next";
import { toast } from "vue-sonner";
import CaptchaWidget from "~/components/auth/CaptchaWidget.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { hostAuthClient } from "~/adapters/web/hostAuthClient";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "Host Portal Sign In — DropNote",
  robots: "noindex",
});

function readPublicCaptchaConfig(): AuthConfigOutput {
  const pub = useRuntimeConfig().public;
  const enabled = String(pub.captchaEnabled).toLowerCase() === "true";
  const provider = pub.captchaProvider === "hcaptcha" ? "hcaptcha" : "turnstile";
  const siteKey =
    provider === "hcaptcha"
      ? String(pub.hcaptchaSiteKey || "")
      : String(pub.turnstileSiteKey || "");
  return {
    captchaEnabled: enabled && Boolean(siteKey),
    captchaProvider: enabled && siteKey ? provider : null,
    captchaSiteKey: enabled && siteKey ? siteKey : null,
  };
}

const captchaConfig = ref<AuthConfigOutput>(readPublicCaptchaConfig());
const captchaToken = ref<string | null>(null);
const captchaRef = ref<{ reset: () => void } | null>(null);

const mode = ref<"password_signin" | "password_signup" | "otp">("password_signin");
const name = ref("");
const email = ref("");
const password = ref("");
const otpCode = ref("");
const otpSent = ref(false);
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);

async function checkExistingSession() {
  try {
    const sess = await apiClient.hostPortal.session();
    if (sess.authenticated) {
      await navigateTo("/portal", { replace: true });
    }
  } catch {
    // ignore
  }
}

function validateEmailInput(): string | null {
  const check = normalizeAndValidateBusinessEmail(email.value);
  if (!check.ok) {
    err.value = check.message;
    return null;
  }
  return check.canonicalEmail;
}

async function submitPasswordAuth() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  const canonical = validateEmailInput();
  if (!canonical) return;
  if (password.value.length < 10) {
    err.value = "Password must be at least 10 characters.";
    return;
  }
  if (
    mode.value === "password_signup" &&
    captchaConfig.value.captchaEnabled &&
    !captchaToken.value
  ) {
    err.value = "Please complete the bot protection check first.";
    return;
  }

  busy.value = true;
  try {
    const res =
      mode.value === "password_signup"
        ? await hostAuthClient.signUpWithPassword({
            name: name.value.trim() || canonical.split("@")[0] || "Host",
            email: canonical,
            password: password.value,
            captchaToken: captchaToken.value,
          })
        : await hostAuthClient.signInWithPassword({
            email: canonical,
            password: password.value,
          });
    if (res.error) {
      throw new Error(res.error.message);
    }
    captchaToken.value = null;
    captchaRef.value?.reset();
    toast.success("Signed in to DropNote Host Portal.");
    await navigateTo("/portal", { replace: true });
  } catch (e) {
    captchaToken.value = null;
    captchaRef.value?.reset();
    err.value = sanitizeErrorMessage(e, "Authentication failed.");
  } finally {
    busy.value = false;
  }
}

async function sendOtp() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  const canonical = validateEmailInput();
  if (!canonical) return;
  if (captchaConfig.value.captchaEnabled && !captchaToken.value) {
    err.value = "Please complete the bot protection check first.";
    return;
  }

  busy.value = true;
  try {
    const res = await hostAuthClient.sendEmailOtp({
      email: canonical,
      captchaToken: captchaToken.value,
    });
    if (res.error) throw new Error(res.error.message);
    otpSent.value = true;
    captchaToken.value = null;
    captchaRef.value?.reset();
    info.value = `Sent 6-digit code to ${canonical}.`;
  } catch (e) {
    captchaToken.value = null;
    captchaRef.value?.reset();
    err.value = sanitizeErrorMessage(e, "Could not send code.");
  } finally {
    busy.value = false;
  }
}

async function verifyOtp() {
  if (busy.value) return;
  err.value = null;
  const canonical = validateEmailInput();
  if (!canonical) return;
  if (!/^\d{6}$/.test(otpCode.value.trim())) {
    err.value = "Enter the 6-digit code from your email.";
    return;
  }

  busy.value = true;
  try {
    const res = await hostAuthClient.verifyEmailOtp({
      email: canonical,
      otp: otpCode.value.trim(),
    });
    if (res.error) throw new Error(res.error.message);
    toast.success("Signed in to DropNote Host Portal.");
    await navigateTo("/portal", { replace: true });
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not verify code.");
  } finally {
    busy.value = false;
  }
}

async function signInPasskey() {
  if (busy.value) return;
  err.value = null;
  busy.value = true;
  try {
    const res = await hostAuthClient.signInWithPasskey();
    if (res.error) throw new Error(res.error.message);
    toast.success("Signed in with Host Passkey.");
    await navigateTo("/portal", { replace: true });
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Passkey sign-in failed.");
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    captchaConfig.value = await apiClient.auth.config();
  } catch {
    captchaConfig.value = readPublicCaptchaConfig();
  }
  void checkExistingSession();
});
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-10">
    <header class="mb-6 space-y-2">
      <p class="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.2em] text-primary">
        <Building2 class="size-3.5" aria-hidden="true" />
        <span>DropNote Host Portal</span>
      </p>
      <h1 class="font-display text-3xl font-bold text-foreground">Venue &amp; Business Sign In</h1>
      <p class="text-xs leading-relaxed text-muted-foreground">
        Separate isolated B2B portal for cafés, bars, campuses, and festivals. Supports custom business emails, passwords, OTP, and Host Passkeys.
      </p>
    </header>

    <div class="surface-card space-y-4 p-5">
      <div class="grid grid-cols-3 gap-1 rounded-xl border border-border bg-secondary p-1 text-[11px] font-semibold">
        <button
          type="button"
          :class="
            cn(
              'min-h-8 rounded-lg px-2',
              mode === 'password_signin'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground',
            )
          "
          @click="mode = 'password_signin'; err = null"
        >
          Sign In
        </button>
        <button
          type="button"
          :class="
            cn(
              'min-h-8 rounded-lg px-2',
              mode === 'password_signup'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground',
            )
          "
          @click="mode = 'password_signup'; err = null"
        >
          Register
        </button>
        <button
          type="button"
          :class="
            cn(
              'min-h-8 rounded-lg px-2',
              mode === 'otp' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
            )
          "
          @click="mode = 'otp'; err = null; otpSent = false"
        >
          Email OTP
        </button>
      </div>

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

      <form
        v-if="mode !== 'otp'"
        class="space-y-3"
        @submit.prevent="submitPasswordAuth"
      >
        <div v-if="mode === 'password_signup'" class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="host-name">Your name</label>
          <input
            id="host-name"
            v-model="name"
            placeholder="Alex"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
        </div>

        <div class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="host-email">Work or venue email</label>
          <input
            id="host-email"
            v-model="email"
            type="email"
            required
            placeholder="team@yourvenue.ch"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
        </div>

        <div class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="host-pass">
            Password <span class="text-[11px] font-normal text-muted-foreground">(min 10 chars)</span>
          </label>
          <input
            id="host-pass"
            v-model="password"
            type="password"
            required
            minlength="10"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
        </div>

        <CaptchaWidget
          v-if="mode === 'password_signup'"
          ref="captchaRef"
          :enabled="captchaConfig.captchaEnabled"
          :provider="captchaConfig.captchaProvider"
          :site-key="captchaConfig.captchaSiteKey"
          action="host-portal-auth"
          @token="(t) => (captchaToken = t)"
          @expired="captchaToken = null"
          @error="(msg) => (err = msg)"
        />

        <button
          type="submit"
          :disabled="busy"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
        >
          <Loader2 v-if="busy" class="size-4 animate-spin" aria-hidden="true" />
          <KeyRound v-else class="size-4" aria-hidden="true" />
          <span>{{ mode === "password_signup" ? "Create Business Account" : "Sign In" }}</span>
        </button>
      </form>

      <div v-else class="space-y-3">
        <div class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="host-otp-email">Work email</label>
          <input
            id="host-otp-email"
            v-model="email"
            type="email"
            placeholder="team@yourvenue.ch"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring"
          />
        </div>

        <div v-if="otpSent" class="space-y-1">
          <label class="block text-xs font-semibold text-foreground" for="host-otp-code">6-digit code</label>
          <input
            id="host-otp-code"
            v-model="otpCode"
            maxlength="6"
            inputmode="numeric"
            placeholder="123456"
            class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm tracking-widest outline-none focus-visible:border-ring"
          />
        </div>

        <CaptchaWidget
          v-if="!otpSent"
          ref="captchaRef"
          :enabled="captchaConfig.captchaEnabled"
          :provider="captchaConfig.captchaProvider"
          :site-key="captchaConfig.captchaSiteKey"
          action="host-portal-auth"
          @token="(t) => (captchaToken = t)"
          @expired="captchaToken = null"
          @error="(msg) => (err = msg)"
        />

        <button
          v-if="!otpSent"
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
          @click="sendOtp"
        >
          <Mail class="size-4" aria-hidden="true" />
          <span>Send 6-Digit Code</span>
        </button>
        <button
          v-else
          type="button"
          :disabled="busy"
          class="theme-motion flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
          @click="verifyOtp"
        >
          <ShieldCheck class="size-4" aria-hidden="true" />
          <span>Verify Code</span>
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
          <span>Sign in with Host Passkey</span>
        </button>
      </div>
    </div>
  </main>
</template>
