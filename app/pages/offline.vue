<script setup lang="ts">
import { onMounted, ref } from "vue";
import { CheckCircle2, CloudOff, Wifi } from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";

useSeoMeta({
  title: "Offline — DropNote",
  description: "DropNote offline status and available cached features.",
  robots: "noindex",
});

const isOnline = useOnlineStatus();
const mounted = ref(false);
const retrying = ref(false);

onMounted(() => {
  mounted.value = true;
});

async function handleRetry() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    const ok = await checkConnection();
    if (ok) {
      toast.success("Back online");
    } else {
      toast.error("Still offline — check your mobile data or Wi-Fi.");
    }
  } finally {
    retrying.value = false;
  }
}
</script>

<template>
  <AppShell
    title="Offline"
    subtitle="Cached views &amp; local tools stay ready"
    :allow-unauthenticated="true"
  >
    <div class="space-y-4">
      <section
        v-if="mounted && isOnline"
        class="surface-card space-y-4 border-emerald-500/35 p-6 text-center"
      >
        <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-500">
          <Wifi class="size-7" aria-hidden="true" />
        </div>
        <div class="space-y-1.5">
          <h2 class="font-display text-xl font-bold text-foreground">You&apos;re back online</h2>
          <p class="mx-auto max-w-sm text-sm text-muted-foreground">
            Your connection is restored. All DropNote features including Radar, Spaces, and live sync
            are ready.
          </p>
        </div>
        <div class="flex flex-wrap justify-center gap-2">
          <NuxtLink
            to="/chats"
            class="theme-motion inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
          >
            Open Chats
          </NuxtLink>
          <NuxtLink
            to="/"
            class="theme-motion inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary px-5 text-sm font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Go to Drop
          </NuxtLink>
        </div>
      </section>

      <OfflineFallbackCard
        v-else
        title="You are currently offline"
        description="Internet-dependent features like Radar, Spaces, and creating or claiming Notes are paused until you reconnect. Use the bar below to browse cached views."
        :retrying="retrying"
        @retry="handleRetry"
      />

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section class="surface-card space-y-2 p-4">
          <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-500">
            <CheckCircle2 class="size-3.5" aria-hidden="true" />
            <span>Works offline</span>
          </p>
          <ul class="space-y-1 text-xs leading-relaxed text-muted-foreground">
            <li>• Read previously opened Chats &amp; saved messages</li>
            <li>• Launch camera to capture or inspect DropCodes &amp; QRs</li>
            <li>• Manage your on-device cryptographic identity, Avatar &amp; Themes</li>
          </ul>
        </section>

        <section class="surface-card space-y-2 p-4">
          <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-500">
            <CloudOff class="size-3.5" aria-hidden="true" />
            <span>Needs connection</span>
          </p>
          <ul class="space-y-1 text-xs leading-relaxed text-muted-foreground">
            <li>• Sending new messages &amp; syncing live replies</li>
            <li>• Publishing new Notes or unlocking scanned DropCodes</li>
            <li>• Live Radar discovery, Spaces check-in &amp; email sign-in</li>
          </ul>
        </section>
      </div>
    </div>
  </AppShell>
</template>
