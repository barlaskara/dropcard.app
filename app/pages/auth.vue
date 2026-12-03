<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import {
  ArrowLeft,
  Fingerprint,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import {
  normalizeAndValidateBusinessEmail,
  normalizeAndValidateTrustedEmail,
  type AuthConfigOutput,
} from "@dropnote/contracts";
import CaptchaWidget from "~/components/auth/CaptchaWidget.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import {
  authClient,
  clearDevicePasskeyPresent,
  extractPasskeyIdFromResult,
  getDevicePasskeyState,
  isAlreadyRegisteredPasskeyError,
  isPlatformPasskeyAvailable,
  markDevicePasskeyPresent,
  type PasskeyLoginStage,
} from "~/adapters/web/authClient";
import { apiClient } from "~/adapters/web/apiClient";
import { bindCurrentDeviceToAccount } from "~/composables/useDeviceIdentity";
import { refreshAuthSession, setAuthSessionState, useAuthed } from "~/composables/useAuthed";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "DropNote · Sign in",
  robots: "noindex",
});

const route = useRoute();

/**
 * Prevents open-redirect attacks via `?next=https://evil.com` or `?next=//evil.com`.
 */
function sanitizeNextPath(raw: unknown): string {
  if (typeof raw !== "string") return "/profile";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/profile";
  }
  return trimmed;
}

function defaultPasskeyLabel(): string {
  if (typeof navigator === "undefined") return "This device";
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone Passkey";
  if (/iPad/i.test(ua)) return "iPad Passkey";
  if (/Macintosh/i.test(ua)) return "Mac Passkey";
  if (/Android/i.test(ua)) return "Android Passkey";
  if (/Windows/i.test(ua)) return "Windows Passkey";
  return "Browser Passkey";
}

const safeNext = computed(() => sanitizeNextPath(route.query.next));

const isOnline = useOnlineStatus();
const { authed, session, ready: authReady } = useAuthed();

const AUTH_BLOCKED_STORAGE_KEY = "dropnote.auth_blocked_until.v1";
const AUTH_BLOCK_DURATION_MS = 24 * 60 * 60 * 1000;

const email = ref("");
const canonicalEmail = ref("");
const acceptedPolicy = ref(false);
const authBlocked = ref(false);
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);

function readAuthBlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(AUTH_BLOCKED_STORAGE_KEY);
    if (!raw) return false;
    const until = Number.parseInt(raw, 10);
    if (Number.isFinite(until) && until > Date.now()) {
      return true;
    }
    window.localStorage.removeItem(AUTH_BLOCKED_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  return false;
}

function isDeviceAccessBlockedError(
  error: { code?: string; status?: number } | null | undefined,
): boolean {
  return error?.code === "AUTH_ACCESS_BLOCKED" || error?.code === "DISPOSABLE_EMAIL_BLOCKED";
}

function lockAuthAccess(): void {
  authBlocked.value = true;
  otpStep.value = false;
  passkeyStep.value = false;
  info.value = null;
  err.value = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        AUTH_BLOCKED_STORAGE_KEY,
        String(Date.now() + AUTH_BLOCK_DURATION_MS),
      );
    } catch {
      // ignore storage errors
    }
  }
}

function readPublicCaptchaConfig(): AuthConfigOutput {
  const pub = useRuntimeConfig().public;
  const enabled = String(pub.captchaEnabled).toLowerCase() === "true";
  const provider = pub.captchaProvider === "hcaptcha" ? "hcaptcha" : "turnstile";
  const siteKey =
    provider === "hcaptcha" ? String(pub.hcaptchaSiteKey || "") : String(pub.turnstileSiteKey || "");
  return {
    captchaEnabled: enabled && Boolean(siteKey),
    captchaProvider: enabled && siteKey ? provider : null,
    captchaSiteKey: enabled && siteKey ? siteKey : null,
  };
}

// Optional CAPTCHA config + token
const captchaConfig = ref<AuthConfigOutput>(readPublicCaptchaConfig());
const captchaToken = ref<string | null>(null);
const captchaRef = ref<{ reset: () => void } | null>(null);

// Step 2: 6-digit confirmation code
const otpStep = ref(false);
const otpDigits = ref<string[]>(["", "", "", "", "", ""]);
const otpInputRefs = ref<(HTMLInputElement | null)[]>([]);
const resendCooldown = ref(0);

// Step 3: Mandatory Passkey Check (with escape hatch)
const passkeyStep = ref(false);
const passkeyAvailable = ref(true);
const passkeyAttemptFailed = ref(false);
const alreadyHasPasskey = ref(false);

const otpCode = computed(() => otpDigits.value.join(""));
const canContinueWithoutPasskey = computed(
  () => alreadyHasPasskey.value || !passkeyAvailable.value || passkeyAttemptFailed.value,
);

const passkeyStage = ref<PasskeyLoginStage | null>(null);
const PASSKEY_STAGE_META: Record<PasskeyLoginStage, { label: string; progressPct: number }> = {
  preparing: { label: "Connecting securely…", progressPct: 25 },
  biometric: { label: "Confirm with Face ID / Touch ID…", progressPct: 52 },
  verifying: { label: "Verifying Passkey…", progressPct: 78 },
  syncing: { label: "Syncing your account…", progressPct: 95 },
};
const passkeyStageLabel = computed(() =>
  passkeyStage.value ? PASSKEY_STAGE_META[passkeyStage.value].label : "Checking Passkey…",
);
const passkeyProgressPct = computed(() =>
  passkeyStage.value ? PASSKEY_STAGE_META[passkeyStage.value].progressPct : 0,
);

let cooldownTimer: ReturnType<typeof setInterval> | null = null;
let finishingSignIn = false;

function startCooldown(seconds = 45) {
  resendCooldown.value = seconds;
  if (cooldownTimer) clearInterval(cooldownTimer);
  cooldownTimer = setInterval(() => {
    if (resendCooldown.value <= 1) {
      resendCooldown.value = 0;
      if (cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
    } else {
      resendCooldown.value -= 1;
    }
  }, 1000);
}

async function finishSignedIn(targetPath?: string) {
  if (finishingSignIn) return;
  finishingSignIn = true;
  const nuxtApp = getActiveNuxtApp();
  try {
    await runInNuxtContext(() => bindCurrentDeviceToAccount(), nuxtApp);
  } catch {
    /* non-fatal */
  }
  await safeNavigateTo(targetPath ?? safeNext.value, undefined, nuxtApp);
}

onMounted(async () => {
  authBlocked.value = readAuthBlocked();
  if (authBlocked.value) return;

  passkeyAvailable.value = await isPlatformPasskeyAvailable();

  try {
    captchaConfig.value = await apiClient.auth.config();
  } catch {
    captchaConfig.value = readPublicCaptchaConfig();
  }

  if (authReady.value && authed.value && !otpStep.value && !passkeyStep.value) {
    await finishSignedIn();
  } else if (!authReady.value) {
    const sess = await refreshAuthSession(false);
    if (sess && !otpStep.value && !passkeyStep.value) {
      await finishSignedIn();
    }
  }
});

onUnmounted(() => {
  if (cooldownTimer) clearInterval(cooldownTimer);
});

function setOtpRef(idx: number, el: unknown) {
  otpInputRefs.value[idx] = el instanceof HTMLInputElement ? el : null;
}

function focusOtpIndex(idx: number) {
  const clamped = Math.max(0, Math.min(5, idx));
  otpInputRefs.value[clamped]?.focus();
  otpInputRefs.value[clamped]?.select();
}

function resetOtpDigits() {
  otpDigits.value = ["", "", "", "", "", ""];
}

function handleOtpInput(idx: number, e: Event) {
  const target = e.target as HTMLInputElement;
  const digits = target.value.replace(/\D/g, "");
  err.value = null;

  if (digits.length > 1) {
    const chars = digits.slice(0, 6).split("");
    const next = [...otpDigits.value];
    for (let i = 0; i < 6; i++) {
      next[i] = chars[i] ?? "";
    }
    otpDigits.value = next;
    focusOtpIndex(Math.min(5, chars.length));
    if (next.every((d) => d.length === 1)) {
      void verifySixDigitCode();
    }
    return;
  }

  const next = [...otpDigits.value];
  next[idx] = digits;
  otpDigits.value = next;

  if (digits && idx < 5) {
    focusOtpIndex(idx + 1);
  }
  if (next.every((d) => d.length === 1)) {
    void verifySixDigitCode();
  }
}

function handleOtpKeydown(idx: number, e: KeyboardEvent) {
  if (e.key === "Backspace") {
    if (otpDigits.value[idx]) {
      const next = [...otpDigits.value];
      next[idx] = "";
      otpDigits.value = next;
      e.preventDefault();
    } else if (idx > 0) {
      const next = [...otpDigits.value];
      next[idx - 1] = "";
      otpDigits.value = next;
      focusOtpIndex(idx - 1);
      e.preventDefault();
    }
  } else if (e.key === "ArrowLeft" && idx > 0) {
    focusOtpIndex(idx - 1);
    e.preventDefault();
  } else if (e.key === "ArrowRight" && idx < 5) {
    focusOtpIndex(idx + 1);
    e.preventDefault();
  } else if (e.key === "Enter" && otpCode.value.length === 6) {
    void verifySixDigitCode();
  }
}

function handleOtpPaste(e: ClipboardEvent) {
  const pasted = e.clipboardData?.getData("text") ?? "";
  const digits = pasted.replace(/\D/g, "").slice(0, 6);
  if (!digits) return;
  e.preventDefault();
  const next = ["", "", "", "", "", ""];
  for (let i = 0; i < digits.length; i++) {
    next[i] = digits[i]!;
  }
  otpDigits.value = next;
  focusOtpIndex(Math.min(5, digits.length));
  if (digits.length === 6) {
    void verifySixDigitCode();
  }
}

function extractPasskeySessionUser(data: unknown): {
  id: string;
  email: string;
  role: "user" | "admin";
  hasPasskey: boolean;
  passkeyCount: number;
} | null {
  if (!data || typeof data !== "object") return null;
  const userObj = (data as { user?: Record<string, unknown> }).user;
  if (!userObj || typeof userObj.id !== "string" || typeof userObj.email !== "string") {
    return null;
  }
  const role = userObj.role === "admin" ? "admin" : "user";
  return {
    id: userObj.id,
    email: userObj.email,
    role,
    hasPasskey: true,
    passkeyCount: 1,
  };
}

async function signInWithPasskey() {
  if (busy.value) return;
  err.value = null;
  info.value = null;

  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to sign in.";
    return;
  }

  busy.value = true;
  passkeyStage.value = "preparing";
  try {
    const res = await authClient.signInWithPasskey({
      onStage: (stage) => {
        passkeyStage.value = stage;
      },
    });
    if (res.error) {
      throw new Error(res.error.message || "Passkey sign-in was cancelled.");
    }
    passkeyStage.value = "syncing";

    const quickUser = extractPasskeySessionUser(res.data);
    if (quickUser) {
      setAuthSessionState({ user: quickUser }, true);
      markDevicePasskeyPresent(quickUser.id);
      void refreshAuthSession(false);
    } else {
      const sess = await refreshAuthSession(true);
      if (sess?.user?.id) {
        markDevicePasskeyPresent(sess.user.id);
      }
    }
    await finishSignedIn();
  } catch (e) {
    err.value = sanitizeErrorMessage(
      e,
      "Passkey sign-in could not be completed. Use your email code below if needed.",
    );
  } finally {
    busy.value = false;
    passkeyStage.value = null;
  }
}

async function sendEmailCode() {
  if (busy.value || authBlocked.value) return;
  err.value = null;
  info.value = null;

  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to receive a confirmation code.";
    return;
  }

  if (!acceptedPolicy.value) {
    err.value = "Confirm that you are 18 or older and accept the text-only safety rules to continue.";
    return;
  }

  let targetEmail: string;
  let hadAliasStripped = false;

  const validation = normalizeAndValidateTrustedEmail(email.value);
  if (!validation.ok) {
    if (validation.code === "DISPOSABLE_DOMAIN") {
      const rawAttempt = email.value.trim();
      const token = captchaToken.value;
      lockAuthAccess();
      if (!captchaConfig.value.captchaEnabled || token) {
        void authClient
          .sendEmailOtp({
            email: rawAttempt,
            captchaToken: token,
          })
          .catch(() => {});
      }
      return;
    }

    const lowered = email.value.trim().toLowerCase();
    const allowServerAdminCheck =
      validation.code === "UNTRUSTED_DOMAIN" &&
      (lowered.endsWith("@dropnote.ch") || route.query.admin === "1");

    if (!allowServerAdminCheck) {
      err.value = validation.message;
      return;
    }

    const adminCheck = normalizeAndValidateBusinessEmail(email.value);
    if (!adminCheck.ok) {
      err.value = adminCheck.message;
      return;
    }
    targetEmail = adminCheck.canonicalEmail;
    hadAliasStripped = adminCheck.hadAliasStripped;
  } else {
    targetEmail = validation.canonicalEmail;
    hadAliasStripped = validation.hadAliasStripped;
  }

  if (captchaConfig.value.captchaEnabled && !captchaToken.value) {
    err.value = "Please complete the bot protection check first.";
    return;
  }

  busy.value = true;
  try {
    const res = await authClient.sendEmailOtp({
      email: targetEmail,
      captchaToken: captchaToken.value,
    });
    if (res.error) {
      if (isDeviceAccessBlockedError(res.error)) {
        lockAuthAccess();
        return;
      }
      throw new Error(res.error.message);
    }

    canonicalEmail.value = targetEmail;
    resetOtpDigits();
    otpStep.value = true;
    startCooldown(45);
    info.value = hadAliasStripped
      ? `6-digit code sent to your normalized inbox (${targetEmail}).`
      : "6-digit confirmation code sent. Check your inbox.";
    captchaRef.value?.reset();
    await nextTick();
    focusOtpIndex(0);
  } catch (e) {
    captchaRef.value?.reset();
    err.value = sanitizeErrorMessage(e, "Could not send confirmation code.");
  } finally {
    busy.value = false;
  }
}

async function verifySixDigitCode() {
  if (busy.value) return;
  const code = otpCode.value;
  if (!/^\d{6}$/.test(code)) {
    err.value = "Enter all 6 digits from your email.";
    return;
  }

  busy.value = true;
  err.value = null;
  info.value = null;

  try {
    const targetEmail = canonicalEmail.value || email.value.trim().toLowerCase();
    const res = await authClient.verifyEmailOtp({
      email: targetEmail,
      otp: code,
    });
    if (res.error) {
      throw new Error(res.error.message);
    }

    const sess = await refreshAuthSession(true);
    const userId = sess?.user?.id ?? null;
    const hasServerPasskey = Boolean(sess?.user?.hasPasskey);

    if (userId && !hasServerPasskey) {
      clearDevicePasskeyPresent(userId);
    }

    const hasLocalPasskey = userId ? getDevicePasskeyState(userId).present : false;
    if (hasServerPasskey && hasLocalPasskey) {
      otpStep.value = false;
      passkeyStep.value = false;
      await finishSignedIn();
      return;
    }

    alreadyHasPasskey.value = hasServerPasskey;
    passkeyAttemptFailed.value = false;
    otpStep.value = false;
    passkeyStep.value = true;
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "That 6-digit code is invalid or expired. Try again.");
    resetOtpDigits();
    await nextTick();
    focusOtpIndex(0);
  } finally {
    busy.value = false;
  }
}

async function enrollPasskey() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  busy.value = true;

  const activeUserId = session.value?.user?.id ?? null;
  try {
    const res = await authClient.addPasskey({
      name: defaultPasskeyLabel(),
    });
    if (res.error) {
      if (isAlreadyRegisteredPasskeyError(res.error)) {
        if (activeUserId) markDevicePasskeyPresent(activeUserId);
        await refreshAuthSession(true);
        toast.success("A Passkey is already active on this device.");
        await finishSignedIn();
        return;
      }
      passkeyAttemptFailed.value = true;
      throw new Error(res.error.message);
    }
    const createdId = extractPasskeyIdFromResult(res.data);
    if (activeUserId) {
      markDevicePasskeyPresent(activeUserId, createdId);
    }
    await refreshAuthSession(true);
    toast.success("Passkey saved — use 1-tap sign-in next time.");
    await finishSignedIn();
  } catch (e) {
    if (isAlreadyRegisteredPasskeyError(e)) {
      if (activeUserId) markDevicePasskeyPresent(activeUserId);
      await refreshAuthSession(true);
      toast.success("A Passkey is already active on this device.");
      await finishSignedIn();
      return;
    }
    passkeyAttemptFailed.value = true;
    err.value = sanitizeErrorMessage(
      e,
      "Passkey setup was cancelled or failed. You can retry or continue with Email OTP.",
    );
  } finally {
    busy.value = false;
  }
}

async function continueWithOtpInstead() {
  if (busy.value) return;
  await finishSignedIn();
}

async function resendCode() {
  if (busy.value || resendCooldown.value > 0) return;
  err.value = null;
  info.value = null;
  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to resend the code.";
    return;
  }

  if (captchaConfig.value.captchaEnabled && !captchaToken.value) {
    err.value = "Go back to complete the bot protection check before requesting a new code.";
    return;
  }

  busy.value = true;
  try {
    const targetEmail = canonicalEmail.value || email.value.trim().toLowerCase();
    const res = await authClient.sendEmailOtp({
      email: targetEmail,
      captchaToken: captchaToken.value,
    });
    if (res.error) {
      if (isDeviceAccessBlockedError(res.error)) {
        lockAuthAccess();
        return;
      }
      throw new Error(res.error.message);
    }
    startCooldown(45);
    info.value = "A fresh 6-digit confirmation code was sent.";
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not resend code.");
  } finally {
    busy.value = false;
  }
}

function goBackToEmail() {
  otpStep.value = false;
  err.value = null;
  info.value = null;
  resetOtpDigits();
}
</script>

<template>
  <!-- Blocked State (e.g. disposable / temporary email abuse prevention) -->
  <section v-if="authBlocked" class="mx-auto max-w-md px-6 pt-5 pb-12">
    <div class="mb-6 flex items-center">
      <BackButton label="Back" fallback="/" />
    </div>
    <div class="surface-card space-y-3 border-destructive/30 bg-destructive/5 p-6">
      <div class="flex items-center gap-2 text-destructive">
        <ShieldAlert class="size-5 shrink-0" aria-hidden="true" />
        <h1 class="font-display text-xl font-bold text-foreground">Access blocked.</h1>
      </div>
      <p class="text-sm leading-relaxed text-muted-foreground">
        Disposable or temporary email addresses are not permitted on DropNote. Further sign-in requests from this device are blocked.
      </p>
    </div>
  </section>

  <!-- Step 3: Mandatory-with-Escape-Hatch On-Device Passkey Enrollment -->
  <section v-else-if="passkeyStep" class="mx-auto max-w-md px-6 pt-5 pb-12">
    <div class="mb-6 flex items-center">
      <BackButton label="Back" fallback="/" />
    </div>
    <header class="mb-7">
      <p class="mb-2 inline-flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-[0.22em] text-emerald-500">
        <ShieldCheck class="size-3.5" aria-hidden="true" />
        <span>Email Verified</span>
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">
        {{ alreadyHasPasskey ? "Add a Passkey here?" : "Create your Passkey." }}
      </h1>
      <p class="text-sm text-muted-foreground">
        {{
          alreadyHasPasskey
            ? "You already have a Passkey on another device. Add one on this device for instant 1-tap login, or continue straight to DropNote."
            : "Enable 1-tap biometric or device unlock so you can sign in instantly without waiting for email codes."
        }}
      </p>
    </header>

    <div class="surface-card space-y-4 p-6">
      <div class="rounded-xl border border-border bg-surface-2 p-3.5 text-xs leading-relaxed text-muted-foreground">
        <p class="font-semibold text-foreground">On-device privacy</p>
        <p class="mt-1">
          Your Face ID, Touch ID, or device PIN never leaves your hardware. DropNote stores only a public verification key. Email OTP stays active if you ever switch or lose a device.
        </p>
      </div>

      <p
        v-if="!passkeyAvailable"
        class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
      >
        This browser does not support platform Passkeys. You can continue using Email OTP.
      </p>

      <p
        v-if="err"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>

      <button
        v-if="passkeyAvailable"
        type="button"
        :disabled="busy"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50"
        @click="enrollPasskey"
      >
        <Fingerprint class="size-4" aria-hidden="true" />
        <span>{{ busy ? "Waiting for device…" : "Create Passkey (1-Tap Login)" }}</span>
      </button>

      <button
        v-if="canContinueWithoutPasskey"
        type="button"
        :disabled="busy"
        class="theme-motion flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
        @click="continueWithOtpInstead"
      >
        {{ alreadyHasPasskey ? "Continue to DropNote" : "Continue with Email OTP instead" }}
      </button>

      <button
        v-if="alreadyHasPasskey"
        type="button"
        :disabled="busy"
        class="theme-motion flex min-h-10 w-full items-center justify-center rounded-xl text-xs font-semibold text-primary hover:underline disabled:opacity-50"
        @click="finishSignedIn('/profile/account')"
      >
        Manage or remove lost Passkeys
      </button>
    </div>
  </section>

  <!-- Step 2: 6-Digit Email OTP Verification -->
  <section v-else-if="otpStep" class="mx-auto max-w-md px-6 pt-5 pb-12">
    <button
      type="button"
      class="theme-motion mb-6 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/70 px-3 text-xs font-semibold text-foreground hover:bg-secondary sm:text-sm"
      @click="goBackToEmail"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      <span>Change email</span>
    </button>

    <header class="mb-8">
      <p class="mb-2 font-display text-xs font-semibold uppercase tracking-[0.22em] text-primary">
        6-Digit Confirmation Code
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">Check your email.</h1>
      <p class="text-sm text-muted-foreground">
        Enter the 6-digit code we sent to
        <span class="font-semibold text-foreground">{{ canonicalEmail || email.trim() }}</span>.
      </p>
    </header>

    <div class="surface-card space-y-5 p-6">
      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Verification code
        </label>
        <div class="grid grid-cols-6 gap-2" @paste="handleOtpPaste">
          <input
            v-for="idx in 6"
            :key="idx"
            :ref="(el) => setOtpRef(idx - 1, el)"
            :value="otpDigits[idx - 1]"
            type="text"
            inputmode="numeric"
            pattern="[0-9]*"
            maxlength="6"
            :autocomplete="idx === 1 ? 'one-time-code' : 'off'"
            :aria-label="`Digit ${idx} of 6`"
            class="h-13 w-full rounded-xl border border-border bg-background text-center font-mono text-xl font-bold text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25"
            @input="handleOtpInput(idx - 1, $event)"
            @keydown="handleOtpKeydown(idx - 1, $event)"
          />
        </div>
      </div>

      <p
        v-if="info"
        class="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary"
      >
        {{ info }}
      </p>
      <p
        v-if="err"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>

      <button
        type="button"
        :disabled="busy || otpCode.length !== 6"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50"
        @click="verifySixDigitCode"
      >
        <ShieldCheck class="size-4" aria-hidden="true" />
        <span>{{ busy ? "Verifying…" : "Verify & Sign in" }}</span>
      </button>

      <button
        type="button"
        :disabled="busy || resendCooldown > 0"
        class="theme-motion flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
        @click="resendCode"
      >
        <RefreshCw class="size-3.5" aria-hidden="true" />
        <span>
          {{
            resendCooldown > 0
              ? `Resend code in ${resendCooldown}s`
              : "Resend 6-digit code"
          }}
        </span>
      </button>
    </div>
  </section>

  <!-- Step 1: Passkey 1-Tap Sign-In or Trusted Email OTP -->
  <section v-else class="mx-auto max-w-md px-6 pt-5 pb-12">
    <div class="mb-6 flex items-center">
      <BackButton label="Back" fallback="/" />
    </div>
    <div
      v-if="!isOnline"
      role="status"
      class="surface-card mb-6 space-y-3 border-amber-500/35 bg-amber-500/10 p-4 text-xs"
    >
      <div class="flex items-start gap-2.5 text-foreground">
        <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
        <div class="space-y-1">
          <p class="font-semibold">You are currently offline</p>
          <p class="leading-relaxed text-muted-foreground">
            Signing in requires an internet connection. Your on-device Drop Studio, Scanner, and Saved Chats still work offline.
          </p>
        </div>
      </div>
      <div class="flex gap-2">
        <NuxtLink
          to="/"
          class="theme-motion inline-flex min-h-9 flex-1 items-center justify-center rounded-xl border border-border bg-background px-3 font-semibold text-foreground"
        >
          Back to Drop
        </NuxtLink>
        <NuxtLink
          to="/chats"
          class="theme-motion inline-flex min-h-9 flex-1 items-center justify-center rounded-xl bg-primary px-3 font-semibold text-primary-foreground"
        >
          Saved Chats
        </NuxtLink>
      </div>
    </div>

    <header class="mb-7">
      <p class="mb-2 font-display text-xs font-semibold uppercase tracking-[0.22em] text-primary">
        DropNote Account
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">
        Private, passwordless sign-in.
      </h1>
      <p class="text-sm text-muted-foreground">
        Verify once with a trusted email or sign in with your Passkey. Strangers never see your email address.
      </p>
    </header>

    <!-- 1-Tap Passkey Sign-In for returning users -->
    <div v-if="passkeyAvailable" class="surface-card mb-5 space-y-3 p-5">
      <button
        type="button"
        :disabled="busy || !isOnline"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50"
        @click="signInWithPasskey"
      >
        <Fingerprint class="size-4" aria-hidden="true" />
        <span>{{ busy && passkeyStage ? passkeyStageLabel : busy ? "Checking Passkey…" : "Sign in with Passkey" }}</span>
      </button>
      <div v-if="busy && passkeyStage" class="space-y-1.5 pt-0.5" aria-live="polite">
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-border">
          <div
            class="h-full rounded-full bg-primary transition-all duration-500 ease-out"
            :style="{ width: `${passkeyProgressPct}%` }"
          />
        </div>
        <p class="text-center text-[11px] font-medium text-muted-foreground">
          {{ passkeyStageLabel }}
        </p>
      </div>
      <p v-else class="text-center text-[11px] text-muted-foreground">
        Already created an account? Tap above for instant 1-tap biometric sign-in.
      </p>
    </div>

    <form class="surface-card space-y-4 p-6" @submit.prevent="sendEmailCode">
      <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        <KeyRound class="size-3.5 text-primary" aria-hidden="true" />
        <span>Verify with 6-Digit Email Code</span>
      </div>

      <div class="space-y-2">
        <label
          for="auth-email"
          class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          Trusted email address
        </label>
        <div class="relative">
          <Mail
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="auth-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="you@gmail.com"
            class="min-h-12 w-full rounded-xl border border-border bg-background pr-4 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          />
        </div>
        <p class="text-[11px] leading-relaxed text-muted-foreground">
          Use a private personal email (not bound to your university or organization). Supported providers: Gmail, iCloud, Outlook/Hotmail/Live, Proton, Yahoo, GMX, Web.de, Bluewin, Hispeed, Sunrise, Posteo, Mailbox.org, T-Online, and Freenet. Disposable inboxes and Gmail dot/+ alias duplicates are blocked.
        </p>
      </div>

      <label class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-2 p-3 text-xs leading-relaxed text-muted-foreground">
        <input
          v-model="acceptedPolicy"
          type="checkbox"
          class="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
        />
        <span>
          I confirm I am <strong class="text-foreground">18 years old or above</strong>, understand DropNote is strictly text-only (no links/URLs or media), and agree to the platform safety rules.
          <NuxtLink to="/about" class="ml-1 font-semibold text-primary underline">
            Learn more
          </NuxtLink>
        </span>
      </label>

      <CaptchaWidget
        ref="captchaRef"
        :enabled="captchaConfig.captchaEnabled"
        :provider="captchaConfig.captchaProvider"
        :site-key="captchaConfig.captchaSiteKey"
        action="email-otp-signin"
        @token="(t) => (captchaToken = t)"
        @expired="captchaToken = null"
        @error="(msg) => (err = msg)"
      />

      <p
        v-if="info"
        class="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary"
      >
        {{ info }}
      </p>
      <p
        v-if="err"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>

      <button
        type="submit"
        :disabled="busy || !isOnline"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary font-display text-sm font-bold text-foreground hover:bg-secondary/80 disabled:opacity-50"
      >
        <Mail class="size-4 text-primary" aria-hidden="true" />
        <span>{{ busy ? "Sending code…" : "Send 6-digit code" }}</span>
      </button>
    </form>
  </section>
</template>
