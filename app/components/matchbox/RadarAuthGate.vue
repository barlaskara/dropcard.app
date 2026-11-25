<script setup lang="ts">
import { computed } from "vue";
import { Lock, Radar, ShieldCheck, ArrowRight, KeyRound } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    nextPath?: string;
  }>(),
  {
    title: "Sign in to unlock Radar",
    description:
      "Live nearby presence, QR venue Spaces, and mutual Hi matches on dropnote.ch are unlocked after quick email verification.",
    nextPath: undefined,
  },
);

import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

const { anonSupported } = useDeviceIdentity();
const route = useRoute();
const authTarget = computed(() => {
  const raw = props.nextPath || route.fullPath || "/radar";
  const safe = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/radar";
  return { path: "/auth", query: { next: safe } };
});
</script>

<template>
  <section class="surface-card mx-auto max-w-md space-y-5 p-6 text-center">
    <div class="relative mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
      <Radar class="size-7" aria-hidden="true" />
      <span
        class="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-lg border border-border bg-card text-foreground shadow-sm"
      >
        <Lock class="size-3" aria-hidden="true" />
      </span>
    </div>

    <div class="space-y-1.5">
      <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
        Members Only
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
          <span class="font-semibold text-foreground">Quick 6-digit email code</span> — enter your
          email and verify with the 6-digit confirmation code sent to your inbox.
        </p>
      </div>
      <div class="flex items-start gap-2.5">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
        <p>
          <span class="font-semibold text-foreground">Swiss-grade privacy</span> — your presence is
          only visible while active in a Space, with adjustable avatar blur and coarse ~1.1 km
          coordinates.
        </p>
      </div>
    </div>

    <div class="space-y-2 pt-1">
      <NuxtLink
        :to="authTarget"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <span>Sign in with 6-digit code</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>

      <NuxtLink
        v-if="anonSupported"
        to="/"
        class="theme-motion flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
      >
        Drop a Note anonymously instead
      </NuxtLink>
    </div>
  </section>
</template>
