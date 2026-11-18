<script setup lang="ts">
import { Check } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import { useMatchbox } from "~/composables/useMatchbox";
import { timeAgo } from "~~/shared/matchbox/time";
import { THEMES, THEME_STORAGE_KEY, applyDocumentTheme } from "~/utils/theme";
import type { ThemeName } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

useHead({
  title: "Settings — Matchbox",
  meta: [
    {
      name: "description",
      content: "Theme selection and honest notes about cryptographic on-device security and limits.",
    },
    { property: "og:title", content: "Settings — Matchbox" },
    { property: "og:description", content: "Themes, privacy notes, security architecture." },
  ],
});

const NOTES: { title: string; body: string }[] = [
  {
    title: "Cryptographic identity keys",
    body: "Your identity is generated on this device. Where the browser supports Ed25519 and X25519 through Web Crypto, real non-extractable keys are used without transmitting private material.",
  },
  {
    title: "Zero-Account architecture",
    body: "All features (Radar, Spaces, Host Mode, Hand-Drawn Sparks, ephemeral messaging) are 100% accessible without registering or signing in. Email is only used optionally for multi-device recovery.",
  },
  {
    title: "Ephemerality & 48-Hour auto-burn",
    body: "Expiring messages and 48-hour spark drops automatically purge from device storage after burning out.",
  },
  {
    title: "Virtual spaces & Host Mode QR",
    body: "Presence ends when you leave a space or geofence — there is no permanent tracking or persistent location trail. Venues and campus spaces can print self-contained /join QR posters.",
  },
  {
    title: "DrawCode Hand-Drawn vision standard",
    body: "DrawCode slips use Donut (Top-Left) and 3 solid circles to lock onto hand-drawn paper notes from any 360° rotation with 3–5x consensus verification.",
  },
  {
    title: "Local abuse prevention",
    body: "Reporting and blocking work instantly on this device to protect your safety and immediately mute unwanted contacts.",
  },
];

const { state, setTheme, unblockTarget } = useMatchbox();

function pickTheme(id: ThemeName) {
  setTheme(id);
  applyDocumentTheme(id);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}
</script>

<template>
  <AppShell title="Settings" subtitle="Appearance and honest limits" :back="{ to: '/profile' }">
    <div class="space-y-6">
      <div class="space-y-3">
        <PWAInstallButton variant="card" />
        <PushNotificationsCard variant="card" />
      </div>

      <section class="surface-card space-y-3 p-5">
        <div>
          <h2 class="font-display text-lg font-bold">Theme System</h2>
          <p class="text-xs text-muted-foreground">
            Choose a high-contrast dark or daylight theme for indoor or outdoor scanning.
          </p>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            v-for="t in THEMES"
            :key="t.id"
            type="button"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold',
                state.theme === t.id
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
              )
            "
            @click="pickTheme(t.id)"
          >
            <span
              class="size-4 shrink-0 rounded-full border border-border"
              :style="{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }"
            />
            <span class="flex-1 truncate text-left">{{ t.label }}</span>
            <Check v-if="state.theme === t.id" class="size-3.5 text-primary" aria-hidden="true" />
          </button>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Blocked and reported
        </h2>
        <div
          v-if="state.blocked.length === 0 && state.reports.length === 0"
          class="surface-card p-5 text-sm text-muted-foreground"
        >
          Nothing here. You can report or block from any conversation, radar peer, or scanned card.
        </div>
        <template v-else>
          <div
            v-for="id in state.blocked"
            :key="id"
            class="surface-card flex items-center gap-3 p-4"
          >
            <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ id }}</span>
            <button
              type="button"
              class="theme-motion min-h-9 rounded-full border border-border px-3 text-xs font-medium hover:bg-surface-2 transition-colors"
              @click="unblockTarget(id)"
            >
              Unblock
            </button>
          </div>
          <p v-if="state.reports.length > 0" class="text-xs text-muted-foreground">
            {{ state.reports.length }} report{{ state.reports.length === 1 ? "" : "s" }} recorded ·
            last one {{ timeAgo(state.reports[0]!.at) }}.
          </p>
        </template>
      </section>

      <section class="space-y-3">
        <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Security &amp; Cryptographic Architecture
        </h2>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div v-for="n in NOTES" :key="n.title" class="surface-card space-y-1 p-5">
            <p class="text-sm font-semibold text-foreground">{{ n.title }}</p>
            <p class="text-xs leading-relaxed text-muted-foreground">{{ n.body }}</p>
          </div>
        </div>
      </section>
    </div>
  </AppShell>
</template>
