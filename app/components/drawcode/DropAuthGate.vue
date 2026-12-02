<script setup lang="ts">
import { computed } from "vue";
import { ArrowRight, KeyRound, Lock, ShieldCheck, Sparkles } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    nextPath?: string;
  }>(),
  {
    title: "Verify once to drop a Note",
    description:
      "Creating hand-drawn DropCodes and QR notes requires a verified account to keep the network safe. Scanning and replying remains open & anonymous.",
    nextPath: undefined,
  },
);

const route = useRoute();
const authTarget = computed(() => {
  const raw = props.nextPath || route.fullPath || "/drop/dropcode";
  const safe = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/drop/dropcode";
  return { path: "/auth", query: { next: safe } };
});
</script>

<template>
  <section class="surface-card mx-auto max-w-md space-y-5 p-6 text-center">
    <div class="relative mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
      <Sparkles class="size-7" aria-hidden="true" />
      <span
        class="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-lg border border-border bg-card text-foreground shadow-sm"
      >
        <Lock class="size-3" aria-hidden="true" />
      </span>
    </div>

    <div class="space-y-1.5">
      <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
        Creator Verification
      </p>
      <h2 class="font-display text-xl font-bold text-foreground">{{ title }}</h2>
      <p class="mx-auto max-w-xs text-sm leading-relaxed text-muted-foreground">
        {{ description }}
      </p>
    </div>

    <div class="space-y-2 rounded-2xl border border-border bg-secondary/50 p-3.5 text-left text-xs text-muted-foreground">
      <div class="flex items-start gap-2.5">
        <KeyRound class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          <span class="font-semibold text-foreground">Quick Email OTP or Passkey</span> — verify once
          with your personal email and create a 1-tap Passkey on this device.
        </p>
      </div>
      <div class="flex items-start gap-2.5">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
        <p>
          <span class="font-semibold text-foreground">Finders stay private</span> — people who find
          and scan your note do not need an account to read it and reply.
        </p>
      </div>
    </div>

    <div class="space-y-2 pt-1">
      <NuxtLink
        :to="authTarget"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <span>Sign in or create account</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>

      <NuxtLink
        to="/scan"
        class="theme-motion flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
      >
        Scan a Note anonymously instead
      </NuxtLink>
    </div>
  </section>
</template>
