<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Check } from "lucide-vue-next";
import { toast } from "vue-sonner";
import type { UserBlockSummaryDto } from "@dropnote/contracts";
import AppShell from "~/components/matchbox/AppShell.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useTheme } from "~/composables/useTheme";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { DEFAULT_THEME } from "~/utils/theme";
import { timeAgo } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Settings — DropNote",
  description:
    "Theme selection and honest notes about Swiss-grade privacy, anonymity, and cryptographic on-device security on dropnote.ch.",
  ogTitle: "Settings — DropNote",
  ogDescription: "Themes, Swiss-grade privacy notes, and cryptographic security on dropnote.ch.",
});

const NOTES: { title: string; body: string }[] = [
  {
    title: "Swiss-grade privacy & anonymity (dropnote.ch)",
    body: "Built around strict data minimization: no real-name mandates, anonymous local device keys by default, automatic ephemerality, and zero ad tracking or third-party data brokers.",
  },
  {
    title: "Cryptographic identity keys",
    body: "Your identity is generated on this device. Where the browser supports Ed25519 and X25519 through Web Crypto, real non-extractable keys are used without transmitting private material.",
  },
  {
    title: "Anonymous by default, email when you want more",
    body: "Dropping & scanning notes and ephemeral chats work anonymously on this device with no sign-in required. Sign in with a 6-digit email code whenever you want multi-device access, Radar, Spaces, or Host Mode.",
  },
  {
    title: "Auto-archive & 30-day inactive cleanup",
    body: "Unkept chats archive after 7 days idle and purge after 30 days. Kept Contacts stay until you delete them.",
  },
  {
    title: "Coarse GPS location (~1.1 km privacy grid)",
    body: "We do NOT store precise GPS coordinates. Open Nearby requires device GPS detection to prevent location spoofing and abuse, and coordinates are rounded to 2 decimal places (approx. 1.1 km accuracy) on both your device and our servers to protect your exact home address.",
  },
  {
    title: "Spaces, symmetric pause & Host Mode QR",
    body: "Hosted venue Spaces work via physical QR check-in without requiring GPS. You can be active in multiple Spaces at once, and pausing a Space is symmetric: it immediately hides you from that Space and hides that Space's peers from your Radar until you resume.",
  },
  {
    title: "DropCode Hand-Drawn vision standard",
    body: "DropCodes use a Donut (Top-Left) or Square and 3 solid circles to lock onto hand-drawn paper notes from any 360° rotation with 3–5x consensus verification.",
  },
  {
    title: "On-screen QR safety & private verification",
    body: "Chat and contact QR codes are intended strictly for on-screen connections (similar to WhatsApp QR, without sharing your phone number)—not for printing or public handouts, to prevent QR phishing. Scanning in-app verifies the link comes from dropnote.ch. Anonymous never means unaccountable: private email and on-device Passkey verification (kept hidden from peers) protect against spam and abuse.",
  },
  {
    title: "Abuse reporting & blocking",
    body: "Blocking immediately closes conversations and hides people across Radar, Spaces, notes, and Chats. Repeat confirmed abuse reports automatically suspend offending accounts.",
  },
];

const { theme, themes, selectTheme, initTheme } = useTheme();
const mounted = ref(false);
const displayedTheme = computed(() => (mounted.value ? theme.value : DEFAULT_THEME));
const serverBlocks = ref<UserBlockSummaryDto[]>([]);
const blocksLoading = ref(true);
const unblockingId = ref<string | null>(null);

async function loadBlocks() {
  blocksLoading.value = true;
  try {
    const res = await apiClient.safety.listBlocks();
    serverBlocks.value = res.blocks;
  } catch {
    // Non-fatal if device identity isn't ready yet
  } finally {
    blocksLoading.value = false;
  }
}

async function handleUnblock(blockId: string) {
  if (unblockingId.value) return;
  unblockingId.value = blockId;
  try {
    await apiClient.safety.unblock({ blockId });
    serverBlocks.value = serverBlocks.value.filter((b) => b.id !== blockId);
    toast.success("Unblocked");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not unblock right now."));
  } finally {
    unblockingId.value = null;
  }
}

onMounted(() => {
  initTheme();
  mounted.value = true;
  void loadBlocks();
});
</script>

<template>
  <AppShell
    title="Settings"
    subtitle="Appearance, Swiss-grade privacy & honest limits"
    :back="{ to: '/profile' }"
  >
    <template #right>
      <NuxtLink
        to="/about"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        About &amp; Help
      </NuxtLink>
    </template>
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
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="t in themes"
            :key="t.id"
            type="button"
            :aria-pressed="displayedTheme === t.id"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold',
                displayedTheme === t.id
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
              )
            "
            @click="selectTheme(t.id)"
          >
            <span
              class="size-4 shrink-0 rounded-full border border-border"
              :style="{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }"
            />
            <span class="flex-1 truncate text-left">{{ t.label }}</span>
            <Check v-if="displayedTheme === t.id" class="size-3.5 text-primary" aria-hidden="true" />
          </button>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Blocked users &amp; threads
        </h2>
        <div
          v-if="blocksLoading"
          class="surface-card p-5 text-sm text-muted-foreground"
        >
          Loading blocked list…
        </div>
        <div
          v-else-if="serverBlocks.length === 0"
          class="surface-card p-5 text-sm text-muted-foreground"
        >
          Nothing here. You can report or block from any conversation, radar peer, or scanned note.
        </div>
        <template v-else>
          <div
            v-for="block in serverBlocks"
            :key="block.id"
            class="surface-card flex items-center gap-3 p-4"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-foreground">{{ block.target_label }}</p>
              <p class="text-[11px] text-muted-foreground">
                Blocked {{ timeAgo(new Date(block.created_at).getTime()) }}
              </p>
            </div>
            <button
              type="button"
              :disabled="unblockingId === block.id"
              class="theme-motion min-h-9 rounded-full border border-border px-3 text-xs font-medium hover:bg-surface-2 transition-colors disabled:opacity-50"
              @click="handleUnblock(block.id)"
            >
              {{ unblockingId === block.id ? "Unblocking…" : "Unblock" }}
            </button>
          </div>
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
