<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from "vue";
import { z } from "zod";
import { Mail, Lock, KeyRound, ArrowLeft, RefreshCw, ShieldCheck, Eye, EyeOff, WifiOff } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { getSupabaseClient } from "~/utils/supabase";
import { getActiveNuxtApp, runInNuxtContext, safeNavigateTo } from "~/utils/nuxt-context";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { bindCurrentDeviceToAccount, useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "DropNote · Sign in",
  robots: "noindex",
});

type AuthTab = "code" | "password";
type PasswordMode = "signin" | "signup";
type OtpPurpose = "email" | "signup";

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

const safeNext = computed(() => sanitizeNextPath(route.query.next));

const { anonSupported } = useDeviceIdentity();
const isOnline = useOnlineStatus();
const tab = ref<AuthTab>("code");
const passwordMode = ref<PasswordMode>("signin");
const email = ref("");
const password = ref("");
const showPassword = ref(false);
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);
const emailExistsNotice = ref(false);

// 6-digit confirmation code step
const otpStep = ref(false);
const otpPurpose = ref<OtpPurpose>("email");
const otpDigits = ref<string[]>(["", "", "", "", "", ""]);
const otpInputRefs = ref<(HTMLInputElement | null)[]>([]);
const resendCooldown = ref(0);

// Optional Set Password step shown after 6-digit email verification
const setPasswordStep = ref(false);
const alreadyHasPassword = ref(false);
const newPassword = ref("");
const confirmNewPassword = ref("");
const showNewPassword = ref(false);

const otpCode = computed(() => otpDigits.value.join(""));

let authSub: { unsubscribe: () => void } | null = null;
let cooldownTimer: ReturnType<typeof setInterval> | null = null;
let finishingSignIn = false;
let suppressAutoRedirect = false;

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

async function finishSignedIn() {
  if (finishingSignIn) return;
  finishingSignIn = true;
  const nuxtApp = getActiveNuxtApp();
  try {
    await runInNuxtContext(() => bindCurrentDeviceToAccount(), nuxtApp);
  } catch {
    /* non-fatal */
  }
  await safeNavigateTo(safeNext.value, undefined, nuxtApp);
}

onMounted(() => {
  const supabase = getSupabaseClient();
  const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "SIGNED_IN" && session) {
      if (suppressAutoRedirect || otpStep.value || setPasswordStep.value) return;
      await finishSignedIn();
    }
  });
  authSub = data.subscription;

  void supabase.auth
    .getSession()
    .then(({ data: sessionData }) => {
      if (sessionData.session && !otpStep.value && !setPasswordStep.value) {
        void finishSignedIn();
      }
    })
    .catch(() => {});
});

onUnmounted(() => {
  authSub?.unsubscribe();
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
    // Handle paste or OS autofill into a single box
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

async function sendEmailCode() {
  if (busy.value) return;
  err.value = null;
  info.value = null;

  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to receive a confirmation code.";
    return;
  }

  const cleanEmail = email.value.trim();
  const parsedEmail = z.string().email().safeParse(cleanEmail);
  if (!parsedEmail.success) {
    err.value = "Please enter a valid email address.";
    return;
  }

  busy.value = true;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: true,
      },
    });
    if (error) throw error;

    otpPurpose.value = "email";
    resetOtpDigits();
    otpStep.value = true;
    startCooldown(45);
    info.value = "6-digit confirmation code sent. Check your inbox.";
    await nextTick();
    focusOtpIndex(0);
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not send confirmation code.");
  } finally {
    busy.value = false;
  }
}

function isEmailAlreadyExistsError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = typeof e.code === "string" ? e.code.toLowerCase() : "";
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  return (
    code === "user_already_exists" ||
    code === "email_exists" ||
    msg.includes("already registered") ||
    msg.includes("already been registered") ||
    msg.includes("already exists") ||
    msg.includes("user_already_exists")
  );
}

async function submitPasswordAuth() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  emailExistsNotice.value = false;

  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to sign in.";
    return;
  }

  const cleanEmail = email.value.trim();
  const parsedEmail = z.string().email().safeParse(cleanEmail);
  if (!parsedEmail.success) {
    err.value = "Please enter a valid email address.";
    return;
  }
  if (password.value.length < 8) {
    err.value = "Password must be at least 8 characters.";
    return;
  }

  busy.value = true;
  suppressAutoRedirect = true;
  try {
    const supabase = getSupabaseClient();
    if (passwordMode.value === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password.value,
        options: {
          data: { has_password: true },
        },
      });
      if (error) {
        if (isEmailAlreadyExistsError(error)) {
          suppressAutoRedirect = false;
          emailExistsNotice.value = true;
          return;
        }
        throw error;
      }

      // When email confirmation is enabled in Supabase, signing up with an already-registered
      // confirmed email returns error=null with an empty user.identities array instead of throwing.
      const identities = data.user?.identities;
      if (!data.session && Array.isArray(identities) && identities.length === 0) {
        suppressAutoRedirect = false;
        emailExistsNotice.value = true;
        return;
      }

      if (data.session) {
        suppressAutoRedirect = false;
        await finishSignedIn();
        return;
      }

      suppressAutoRedirect = false;
      otpPurpose.value = "signup";
      resetOtpDigits();
      otpStep.value = true;
      startCooldown(45);
      info.value = "Enter the 6-digit confirmation code sent to your email.";
      await nextTick();
      focusOtpIndex(0);
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password.value,
      });
      if (error) throw error;
      if (data.user && data.user.user_metadata?.has_password !== true) {
        await supabase.auth.updateUser({ data: { has_password: true } }).catch(() => {});
      }
      suppressAutoRedirect = false;
      if (data.session) {
        await finishSignedIn();
      }
    }
  } catch (e) {
    suppressAutoRedirect = false;
    err.value = sanitizeErrorMessage(e, "Could not sign in right now. Please try again.");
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
  suppressAutoRedirect = true;

  try {
    const supabase = getSupabaseClient();
    const cleanEmail = email.value.trim();
    const primaryType = otpPurpose.value;
    const fallbackType: OtpPurpose = primaryType === "email" ? "signup" : "email";

    let res = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: code,
      type: primaryType,
    });

    if (res.error) {
      const retry = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: fallbackType,
      });
      if (!retry.error) {
        res = retry;
      }
    }

    if (res.error) throw res.error;
    if (res.data?.session) {
      // If user signed up with a password already, continue straight in
      if (otpPurpose.value === "signup") {
        suppressAutoRedirect = false;
        await finishSignedIn();
        return;
      }
      alreadyHasPassword.value = res.data.user?.user_metadata?.has_password === true;
      newPassword.value = "";
      confirmNewPassword.value = "";
      otpStep.value = false;
      setPasswordStep.value = true;
    } else {
      info.value = "Email verified! Signing you in…";
    }
  } catch (e) {
    suppressAutoRedirect = false;
    err.value = sanitizeErrorMessage(e, "That 6-digit code is invalid or expired. Try again.");
    resetOtpDigits();
    await nextTick();
    focusOtpIndex(0);
  } finally {
    busy.value = false;
  }
}

async function savePasswordAfterOtp() {
  if (busy.value) return;
  err.value = null;

  if (newPassword.value.length < 8) {
    err.value = "Password must be at least 8 characters.";
    return;
  }
  if (newPassword.value !== confirmNewPassword.value) {
    err.value = "Passwords do not match.";
    return;
  }

  busy.value = true;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({
      password: newPassword.value,
      data: { has_password: true },
    });
    if (error) throw error;
    toast.success("Password saved — you can now sign in with email & password anytime.");
    suppressAutoRedirect = false;
    await finishSignedIn();
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not save password.");
  } finally {
    busy.value = false;
  }
}

async function skipPasswordSetup() {
  if (busy.value) return;
  suppressAutoRedirect = false;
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
  busy.value = true;
  try {
    const supabase = getSupabaseClient();
    const cleanEmail = email.value.trim();
    if (otpPurpose.value === "signup") {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: cleanEmail,
      });
      if (error) throw error;
    } else {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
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
  suppressAutoRedirect = false;
  otpStep.value = false;
  err.value = null;
  info.value = null;
  emailExistsNotice.value = false;
  resetOtpDigits();
}
</script>

<template>
  <!-- Step 3: Set Password right after 6-Digit Email Verification -->
  <section v-if="setPasswordStep" class="mx-auto max-w-md px-6 pt-16 pb-12">
    <header class="mb-7">
      <p class="mb-2 inline-flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-[0.22em] text-emerald-500">
        <ShieldCheck class="size-3.5" aria-hidden="true" />
        <span>Email Verified</span>
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">
        {{ alreadyHasPassword ? "Update your password?" : "Set a password." }}
      </h1>
      <p class="text-sm text-muted-foreground">
        {{
          alreadyHasPassword
            ? "Your email is verified. Set a new password now if you'd like to reset it, or continue straight to DropNote."
            : "Set a password now so you can sign in with your password next time without waiting for an email code."
        }}
      </p>
    </header>

    <form class="surface-card space-y-4 p-6" @submit.prevent="savePasswordAfterOtp">
      <div class="space-y-2">
        <label
          for="otp-new-password"
          class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          {{ alreadyHasPassword ? "New Password" : "Password" }}
        </label>
        <div class="relative">
          <Lock
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="otp-new-password"
            v-model="newPassword"
            :type="showNewPassword ? 'text' : 'password'"
            autocomplete="new-password"
            required
            minlength="8"
            placeholder="At least 8 characters"
            class="min-h-12 w-full rounded-xl border border-border bg-background pr-11 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          />
          <button
            type="button"
            class="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
            :aria-label="showNewPassword ? 'Hide password' : 'Show password'"
            @click="showNewPassword = !showNewPassword"
          >
            <EyeOff v-if="showNewPassword" class="size-4" aria-hidden="true" />
            <Eye v-else class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <label
          for="otp-confirm-password"
          class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          Confirm Password
        </label>
        <div class="relative">
          <Lock
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="otp-confirm-password"
            v-model="confirmNewPassword"
            :type="showNewPassword ? 'text' : 'password'"
            autocomplete="new-password"
            required
            minlength="8"
            placeholder="Re-enter password"
            class="min-h-12 w-full rounded-xl border border-border bg-background pr-4 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          />
        </div>
      </div>

      <p
        v-if="err"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>

      <button
        type="submit"
        :disabled="busy || newPassword.length < 8"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-50"
      >
        <ShieldCheck class="size-4" aria-hidden="true" />
        <span>{{ busy ? "Saving password…" : "Save password & continue" }}</span>
      </button>

      <button
        type="button"
        :disabled="busy"
        class="theme-motion flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
        @click="skipPasswordSetup"
      >
        Skip for now
      </button>
    </form>
  </section>

  <!-- Step 2: 6-Digit Supabase Confirmation Code Verification -->
  <section v-else-if="otpStep" class="mx-auto max-w-md px-6 pt-16 pb-12">
    <button
      type="button"
      class="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
      @click="goBackToEmail"
    >
      <ArrowLeft class="size-3.5" aria-hidden="true" />
      <span>Change email</span>
    </button>

    <header class="mb-8">
      <p class="mb-2 font-display text-xs font-semibold uppercase tracking-[0.22em] text-primary">
        6-Digit Confirmation Code
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">Check your email.</h1>
      <p class="text-sm text-muted-foreground">
        Enter the 6-digit code we sent to
        <span class="font-semibold text-foreground">{{ email.trim() }}</span
        >.
      </p>
    </header>

    <div class="surface-card space-y-5 p-6">
      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Verification code
        </label>
        <div
          class="grid grid-cols-6 gap-2"
          @paste="handleOtpPaste"
        >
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

  <!-- Step 1: Email Entry -->
  <section v-else class="mx-auto max-w-md px-6 pt-16 pb-12">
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
        {{ tab === "code" ? "Sign in with a code." : passwordMode === "signin" ? "Welcome back." : "Create account." }}
      </h1>
      <p class="text-sm text-muted-foreground">
        {{
          tab === "code"
            ? anonSupported
              ? "We'll email you a 6-digit code to back up your anonymous device identity for multi-device access and unlock Radar & Spaces."
              : "Anonymous browser mode isn't supported on this device. Sign in with a 6-digit email code to use DropNote."
            : passwordMode === "signin"
              ? "Sign in with your email and password."
              : "Sign up with a password — we'll send a 6-digit code to confirm your email."
        }}
      </p>
    </header>

    <!-- Auth method tabs -->
    <div class="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-secondary p-1">
      <button
        type="button"
        :class="[
          'flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors',
          tab === 'code'
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="
          tab = 'code';
          err = null;
          info = null;
          emailExistsNotice = false;
        "
      >
        <KeyRound class="size-3.5" aria-hidden="true" />
        <span>6-Digit Code</span>
      </button>
      <button
        type="button"
        :class="[
          'flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors',
          tab === 'password'
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground',
        ]"
        @click="
          tab = 'password';
          err = null;
          info = null;
          emailExistsNotice = false;
        "
      >
        <Lock class="size-3.5" aria-hidden="true" />
        <span>Password</span>
      </button>
    </div>

    <form
      class="surface-card space-y-4 p-6"
      @submit.prevent="tab === 'code' ? sendEmailCode() : submitPasswordAuth()"
    >
      <div v-if="tab === 'password'" class="grid grid-cols-2 gap-1 rounded-lg bg-secondary/70 p-0.5">
        <button
          v-for="m in (['signin', 'signup'] as const)"
          :key="m"
          type="button"
          :class="[
            'rounded-md py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors',
            passwordMode === m
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="
            passwordMode = m;
            err = null;
            info = null;
            emailExistsNotice = false;
          "
        >
          {{ m === "signin" ? "Sign in" : "Sign up" }}
        </button>
      </div>

      <div class="space-y-2">
        <label
          for="auth-email"
          class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          Email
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
            inputmode="email"
            required
            placeholder="you@example.com"
            class="min-h-12 w-full rounded-xl border border-border bg-background pr-4 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
            @input="emailExistsNotice = false"
          />
        </div>
      </div>

      <div v-if="tab === 'password'" class="space-y-2">
        <div class="flex items-center justify-between">
          <label
            for="auth-password"
            class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            Password
          </label>
          <button
            v-if="passwordMode === 'signin'"
            type="button"
            class="text-[11px] font-semibold text-primary hover:underline"
            @click="
              tab = 'code';
              err = null;
              emailExistsNotice = false;
              info = 'Verify with a 6-digit code to sign in or set a new password.';
            "
          >
            Forgot password? Use 6-digit code
          </button>
        </div>
        <div class="relative">
          <Lock
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="auth-password"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            :autocomplete="passwordMode === 'signin' ? 'current-password' : 'new-password'"
            required
            minlength="8"
            placeholder="At least 8 characters"
            class="min-h-12 w-full rounded-xl border border-border bg-background pr-11 pl-10 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          />
          <button
            type="button"
            class="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            @click="showPassword = !showPassword"
          >
            <EyeOff v-if="showPassword" class="size-4" aria-hidden="true" />
            <Eye v-else class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        v-if="emailExistsNotice"
        role="alert"
        class="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-foreground"
      >
        <p class="font-semibold text-amber-600 dark:text-amber-400">
          An account with this email already exists.
        </p>
        <p class="text-muted-foreground">
          Sign in with your password, or verify with a 6-digit email code to sign in and set a new password.
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground"
            @click="
              passwordMode = 'signin';
              emailExistsNotice = false;
              err = null;
            "
          >
            Sign in with password
          </button>
          <button
            type="button"
            class="rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-secondary"
            @click="
              tab = 'code';
              emailExistsNotice = false;
              err = null;
              info = 'Click below to send a 6-digit code to this email.';
            "
          >
            Use 6-digit code instead
          </button>
        </div>
      </div>

      <p
        v-if="err"
        class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      >
        {{ err }}
      </p>
      <p
        v-if="info"
        class="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary"
      >
        {{ info }}
      </p>

      <button
        type="submit"
        :disabled="busy"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60"
      >
        <span>
          {{
            busy
              ? "Sending…"
              : tab === "code"
                ? "Send 6-digit code"
                : passwordMode === "signin"
                  ? "Sign in"
                  : "Create account & get 6-digit code"
          }}
        </span>
      </button>
    </form>

    <p class="mt-6 text-center text-[11px] leading-relaxed text-muted-foreground">
      {{
        anonSupported
          ? "Swiss-grade privacy on dropnote.ch: signing in backs up your anonymous device identity for multi-device access and unlocks Radar, Spaces, and Host Mode."
          : "Swiss-grade privacy on dropnote.ch: email sign-in gives you full access to DropCodes, Quick QRs, Chats, Radar, and Spaces on this browser."
      }}
    </p>
  </section>
</template>
