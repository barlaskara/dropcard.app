<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from "vue";
import { z } from "zod";
import { Mail, Lock, CheckCircle2 } from "lucide-vue-next";
import { getSupabaseClient } from "~/utils/supabase";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";

useHead({
  title: "Matchbox · Sign in",
  meta: [{ name: "robots", content: "noindex" }],
});

type Mode = "signin" | "signup";

const route = useRoute();
const router = useRouter();
const next = computed(() => (typeof route.query.next === "string" ? route.query.next : "/profile"));

const mode = ref<Mode>("signin");
const email = ref("");
const password = ref("");
const busy = ref(false);
const err = ref<string | null>(null);
const info = ref<string | null>(null);
const emailSent = ref(false);

let authSub: { unsubscribe: () => void } | null = null;

onMounted(() => {
  const supabase = getSupabaseClient();
  const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "SIGNED_IN" && session) {
      try {
        await apiPost("/api/chats/bind", { anonToken: getAnonToken() });
      } catch {
        /* non-fatal */
      }
      void router.push(next.value);
    }
  });
  authSub = data.subscription;

  supabase.auth.getSession().then(({ data: sessionData }) => {
    if (sessionData.session) {
      apiPost("/api/chats/bind", { anonToken: getAnonToken() })
        .catch(() => {})
        .finally(() => void router.push(next.value));
    }
  });
});

onUnmounted(() => {
  authSub?.unsubscribe();
});

function validate() {
  const e = z.string().email().safeParse(email.value.trim());
  if (!e.success) return "That doesn't look like an email.";
  if (password.value.length < 8) return "Password must be at least 8 characters.";
  return null;
}

async function submit() {
  if (busy.value) return;
  err.value = null;
  info.value = null;
  const v = validate();
  if (v) {
    err.value = v;
    return;
  }
  busy.value = true;
  try {
    const supabase = getSupabaseClient();
    if (mode.value === "signup") {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth${route.query.next ? `?next=${encodeURIComponent(String(route.query.next))}` : ""}`
          : undefined;
      const { data, error } = await supabase.auth.signUp({
        email: email.value.trim(),
        password: password.value,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) throw error;
      if (!data.session) {
        emailSent.value = true;
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.value.trim(),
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

async function resendConfirmation() {
  err.value = null;
  info.value = null;
  busy.value = true;
  try {
    const supabase = getSupabaseClient();
    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/auth${route.query.next ? `?next=${encodeURIComponent(String(route.query.next))}` : ""}`
        : undefined;
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.value.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw error;
    info.value = "Confirmation email resent.";
  } catch (e) {
    err.value = e instanceof Error ? e.message : "Could not resend.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section v-if="emailSent" class="px-6 pt-20 pb-12 max-w-md mx-auto">
    <header class="mb-10">
      <p class="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">
        Confirm your email
      </p>
      <h1 class="font-display text-3xl text-ink mb-3">Almost there.</h1>
      <p class="text-ink-muted text-sm">
        We sent a confirmation link to <span class="text-ink">{{ email }}</span>. Tap it on this
        device to activate your account, then come back to sign in.
      </p>
    </header>
    <div class="bg-embers ring-1 ring-white/5 p-6 rounded-3xl space-y-4">
      <div class="flex items-center gap-3 text-ink">
        <CheckCircle2 class="size-5 text-flare" />
        <span class="text-sm">Waiting for confirmation…</span>
      </div>
      <p v-if="info" class="text-flare text-xs ring-1 ring-flare/20 bg-flare/10 rounded-lg px-3 py-2">
        {{ info }}
      </p>
      <p v-if="err" class="text-pulse text-xs ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
        {{ err }}
      </p>
      <button
        type="button"
        :disabled="busy"
        class="w-full bg-flare text-night py-3 rounded-xl font-semibold disabled:opacity-60 font-display"
        @click="resendConfirmation"
      >
        {{ busy ? "Resending…" : "Resend confirmation email" }}
      </button>
      <button
        type="button"
        class="w-full text-ink-muted text-xs uppercase tracking-widest py-2"
        @click="
          emailSent = false;
          mode = 'signin';
        "
      >
        Back to sign in
      </button>
    </div>
  </section>

  <section v-else class="px-6 pt-20 pb-12 max-w-md mx-auto">
    <header class="mb-8">
      <p class="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">
        {{ mode === "signin" ? "Welcome back" : "Create account" }}
      </p>
      <h1 class="font-display text-3xl text-ink mb-3">
        {{ mode === "signin" ? "Sign in to Matchbox." : "Keep your sparks." }}
      </h1>
      <p class="text-ink-muted text-sm">
        {{
          mode === "signin"
            ? "Use your email and password."
            : "Email + password. We'll send one confirmation email to verify it's you."
        }}
      </p>
    </header>

    <div class="flex gap-1 mb-6 bg-embers ring-1 ring-white/5 rounded-xl p-1">
      <button
        v-for="m in (['signin', 'signup'] as const)"
        :key="m"
        type="button"
        :class="[
          'flex-1 py-2 rounded-lg text-xs uppercase tracking-widest font-semibold transition-colors',
          mode === m ? 'bg-flare text-night' : 'text-ink-muted',
        ]"
        @click="
          mode = m;
          err = null;
          info = null;
        "
      >
        {{ m === "signin" ? "Sign in" : "Sign up" }}
      </button>
    </div>

    <div class="bg-embers ring-1 ring-white/5 p-6 rounded-3xl">
      <label class="block text-xs font-medium uppercase tracking-widest text-ink-muted mb-3">
        Email
      </label>
      <div class="relative mb-4">
        <Mail class="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-dim" />
        <input
          v-model="email"
          type="email"
          autocomplete="email"
          inputmode="email"
          placeholder="you@somewhere.com"
          class="w-full bg-night/50 border-0 ring-1 ring-white/10 rounded-xl pl-10 pr-4 py-3 text-ink placeholder:text-ink-dim focus:ring-flare/60 focus:outline-none"
        />
      </div>

      <label class="block text-xs font-medium uppercase tracking-widest text-ink-muted mb-3">
        Password
      </label>
      <div class="relative mb-5">
        <Lock class="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-dim" />
        <input
          v-model="password"
          type="password"
          :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'"
          placeholder="At least 8 characters"
          class="w-full bg-night/50 border-0 ring-1 ring-white/10 rounded-xl pl-10 pr-4 py-3 text-ink placeholder:text-ink-dim focus:ring-flare/60 focus:outline-none"
          @keydown.enter="submit"
        />
      </div>

      <p v-if="err" class="text-pulse text-xs mb-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
        {{ err }}
      </p>
      <p v-if="info" class="text-flare text-xs mb-4 ring-1 ring-flare/20 bg-flare/10 rounded-lg px-3 py-2">
        {{ info }}
      </p>

      <button
        type="button"
        :disabled="busy"
        class="w-full bg-flare text-night py-3 rounded-xl font-semibold disabled:opacity-60 font-display"
        @click="submit"
      >
        {{ busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account" }}
      </button>
    </div>

    <p class="text-center text-[11px] text-ink-dim mt-6 leading-relaxed">
      {{
        mode === "signup"
          ? "Registering binds your anonymous chats to your account so they don't burn out."
          : "Forgot your password? Email reset is coming soon — for now create a new account."
      }}
    </p>
  </section>
</template>
