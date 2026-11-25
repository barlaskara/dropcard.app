<script setup lang="ts">
import { computed } from "vue";
import { ArrowRight, KeyRound, Mail, ShieldCheck } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    nextPath?: string;
  }>(),
  {
    title: "Email sign-in required on this browser",
    description:
      "Anonymous on-device mode isn't supported on this older browser. Sign in with your email to drop Notes, scan codes, chat, and explore Spaces.",
    nextPath: undefined,
  },
);

const route = useRoute();
const authTarget = computed(() => {
  const raw = props.nextPath || route.fullPath || "/";
  const safe = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") ? raw : "/";
  return { path: "/auth", query: { next: safe } };
});
</script>

<template>
  <section class="surface-card mx-auto max-w-md space-y-5 p-6 text-center">
    <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
      <Mail class="size-7" aria-hidden="true" />
    </div>

    <div class="space-y-1.5">
      <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
        Email Authentication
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
          <span class="font-semibold text-foreground">6-digit code or password</span> — sign in or
          create an account with your email in seconds.
        </p>
      </div>
      <div class="flex items-start gap-2.5">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
        <p>
          <span class="font-semibold text-foreground">All features unlocked</span> — DropCodes,
          Quick QRs, scanning, 48h chats, Radar, and Spaces stay synced to your account.
        </p>
      </div>
    </div>

    <div class="pt-1">
      <NuxtLink
        :to="authTarget"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <span>Sign in with Email</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>
    </div>
  </section>
</template>
