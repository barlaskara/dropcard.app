<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from "vue";
import { z } from "zod";
import { Mail, Lock, KeyRound, ArrowLeft, RefreshCw, ShieldCheck } from "lucide-vue-next";
import { getSupabaseClient } from "~/utils/supabase";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "Dropnote · Sign in",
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

const tab = ref<AuthTab>("code");
const passwordMode = ref<PasswordMode>("signin");
const email = ref("");
const password = ref("");
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);

// 6-digit confirmation code step
const otpStep = ref(false);
const otpPurpose = ref<OtpPurpose>("email");
const otpDigits = ref<string[]>(["", "", "", "", "", ""]);
const otpInputRefs = ref<(HTMLInputElement | null)[]>([]);
const resendCooldown = ref(0);

const otpCode = computed(() => otpDigits.value.join(""));

let authSub: { unsubscribe: () => void } | null = null;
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

async function finishSignedIn() {
  if (finishingSignIn) return;
  finishingSignIn = true;
  try {
    await apiPost("/api/chats/bind", { anonToken: getAnonToken() || undefined });
  } catch {
    /* non-fatal */
  }
  await navigateTo(safeNext.value);
}

onMounted(() => {
  const supabase = getSupabaseClient();
  const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "SIGNED_IN" && session) {
      await finishSignedIn();
    }
  });
  authSub = data.subscription;

  void supabase.auth.getSession().then(({ data: sessionData }) => {
    if (sessionData.session) {
      void finishSignedIn();
    }
  });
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
    err.value = e instanceof Error ? e.message : "Could not send confirmation code.";
  } finally {
    busy.value = false;
  }
}

async function submitPasswordAuth() {
  if (busy.value) return;
  err.value = null;
  info.value = null;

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
  try {
    const supabase = getSupabaseClient();
    if (passwordMode.value === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password.value,
      });
      if (error) throw error;
      if (!data.session) {
        otpPurpose.value = "signup";
        resetOtpDigits();
        otpStep.value = true;
        startCooldown(45);
        info.value = "Enter the 6-digit confirmation code sent to your email.";
        await nextTick();
        focusOtpIndex(0);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password.value,
      });
      if (error) throw error;
    }
  } catch (e) {
    err.value = e instanceof Error ? e.message : "Something went wrong.";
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
      await finishSignedIn();
    } else {
      info.value = "Email verified! Signing you in…";
    }
  } catch (e) {
    err.value =
      e instanceof Error ? e.message : "That 6-digit code is invalid or expired. Try again.";
    resetOtpDigits();
    await nextTick();
    focusOtpIndex(0);
  } finally {
    busy.value = false;
  }
}

async function resendCode() {
  if (busy.value || resendCooldown.value > 0) return;
  err.value = null;
  info.value = null;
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
    err.value = e instanceof Error ? e.message : "Could not resend code.";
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
  <!-- Step 2: 6-Digit Supabase Confirmation Code Verification -->
  <section v-if="otpStep" class="mx-auto max-w-md px-6 pt-16 pb-12">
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
    <header class="mb-7">
      <p class="mb-2 font-display text-xs font-semibold uppercase tracking-[0.22em] text-primary">
        Dropnote Account
      </p>
      <h1 class="mb-2.5 font-display text-3xl font-bold text-foreground">
        {{ tab === "code" ? "Sign in with a code." : passwordMode === "signin" ? "Welcome back." : "Create account." }}
      </h1>
      <p class="text-sm text-muted-foreground">
        {{
          tab === "code"
            ? "We'll email you a 6-digit code to back up your anonymous device identity for multi-device access and unlock Radar & Spaces."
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
          />
        </div>
      </div>

      <div v-if="tab === 'password'" class="space-y-2">
        <label
          for="auth-password"
          class="block text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          Password
        </label>
        <div class="relative">
          <Lock
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="auth-password"
            v-model="password"
            type="password"
            :autocomplete="passwordMode === 'signin' ? 'current-password' : 'new-password'"
            required
            minlength="8"
            placeholder="At least 8 characters"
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
      Swiss-grade privacy on dropnote.ch: signing in backs up your anonymous device identity for
      multi-device access and unlocks Radar, Spaces, and Host Mode.
    </p>
  </section>
</template>
