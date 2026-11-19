<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from "vue";
import {
  Check,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Layers,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  TicketPercent,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarCard, { type RadarPeerView } from "~/components/matchbox/RadarCard.vue";
import RadarGridCard from "~/components/matchbox/RadarGridCard.vue";
import PendingMatchCard from "~/components/matchbox/PendingMatchCard.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { playMatchSound } from "~~/shared/drawcode";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import type { RadarView } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Radar — Matchbox",
  description:
    "See who is checked into this space or nearby pool, set your blur & caption inline, and send a blind mutual Hi.",
  ogTitle: "Radar — Matchbox",
  ogDescription: "Presence-based, private, and never public.",
});

const CAPTION_IDEAS = ["Waiting for a friend.", "Reading / coffee break.", "Down to chat."];

const { authed, ready: authReady } = useAuthed();
const { ready: deviceReady } = useDeviceIdentity();
const { state, setPresence, pendingMatches } = useMatchbox();

const manualView = ref<RadarView | null>(null);
const index = ref(0);
const livePeers = ref<RadarPeerView[]>([]);
const loadingPeers = ref(true);
const passedIds = ref<Set<string>>(new Set());
const sendingHiId = ref<string | null>(null);

const editingPresence = ref(false);
const captionDraft = ref(state.value.presence.caption);
const anonymityDraft = ref(state.value.presence.anonymity);
const anonymityPercent = computed({
  get: () => Math.round(anonymityDraft.value * 100),
  set: (v: number) => {
    anonymityDraft.value = v / 100;
  },
});

watch(
  () => [state.value.presence.caption, state.value.presence.anonymity] as const,
  ([cap, anon]) => {
    captionDraft.value = cap;
    anonymityDraft.value = anon;
  },
);

const pool = computed(() => state.value.presence.pool);

async function refreshRadar() {
  if (!authed.value) {
    livePeers.value = [];
    loadingPeers.value = false;
    return;
  }
  const anonToken = getAnonToken() || undefined;
  try {
    await apiPost("/api/spaces/checkin", {
      shortId: pool.value,
      anonToken,
      caption: state.value.presence.caption,
      anonymity: state.value.presence.anonymity,
      avatarSeed: state.value.identity?.avatarSeed || state.value.identity?.publicKeyHex,
      displayHint: state.value.identity?.id,
    });
  } catch {
    // keep reading peers even if heartbeat skipped
  }

  try {
    const res = await apiPost<{ peers?: RadarPeerView[] }>("/api/spaces/peers", {
      shortId: pool.value,
      anonToken,
    });
    if (res?.peers) {
      livePeers.value = res.peers;
    }
  } catch {
    // ignore offline
  } finally {
    loadingPeers.value = false;
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

watch(
  [authReady, authed, deviceReady, pool],
  ([isAuthReady, isAuthed, isDeviceReady]) => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (!isAuthReady || !isAuthed) {
      livePeers.value = [];
      loadingPeers.value = false;
      return;
    }
    if (!isDeviceReady) return;
    loadingPeers.value = true;
    void refreshRadar();
    pollTimer = setInterval(() => void refreshRadar(), 12_000);
  },
  { immediate: true },
);

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});

const peers = computed(() => {
  const blocked = new Set(state.value.blocked);
  return livePeers.value.filter((p) => !passedIds.value.has(p.id) && !blocked.has(p.id));
});

const recommended = computed<RadarView>(() => (peers.value.length >= 13 ? "swipe" : "grid"));
const view = computed<RadarView>(() => manualView.value ?? recommended.value);

const current = computed(() => peers.value[Math.min(index.value, Math.max(0, peers.value.length - 1))]);
const poolMeta = computed(
  () =>
    state.value.pools.find((p) => p.id === pool.value) ??
    state.value.pools[0] ?? { id: "open", name: "Open · nearby", kind: "gps" as const },
);

function handleSavePresence() {
  setPresence({
    caption: captionDraft.value.trim(),
    anonymity: anonymityDraft.value,
    checkedInAt: Date.now(),
  });
  editingPresence.value = false;
  toast.success("Presence updated for this space");
  setTimeout(() => void refreshRadar(), 250);
}

async function handleSayHi(targetDeviceId: string) {
  if (sendingHiId.value) return;
  sendingHiId.value = targetDeviceId;
  try {
    const res = await apiPost<{ status: "mutual" | "sent"; chatId?: string }>("/api/spaces/hi", {
      toDeviceId: targetDeviceId,
      anonToken: getAnonToken() || undefined,
    });
    if (res.status === "mutual" && res.chatId) {
      try {
        playMatchSound();
      } catch {
        // ignore
      }
      livePeers.value = livePeers.value.map((p) =>
        p.id === targetDeviceId ? { ...p, alreadySentByMe: true, mutualChatId: res.chatId } : p,
      );
      const chatId = res.chatId;
      toast.success("It's mutual!", {
        description: "You both said Hi — opening your private chat.",
        action: {
          label: "Open Chat",
          onClick: () => void navigateTo(`/chat/${chatId}`),
        },
      });
    } else {
      livePeers.value = livePeers.value.map((p) =>
        p.id === targetDeviceId ? { ...p, alreadySentByMe: true } : p,
      );
      toast.success("Hi sent silently", {
        description: "They'll only know if they say Hi back to you.",
      });
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not send Hi right now.");
  } finally {
    sendingHiId.value = null;
  }
}

function handlePassCurrent() {
  if (!current.value) return;
  const next = new Set(passedIds.value);
  next.add(current.value.id);
  passedIds.value = next;
  index.value = Math.min(index.value, Math.max(0, peers.value.length - 2));
}
</script>

<template>
  <AppShell
    title="Radar"
    :subtitle="
      authed
        ? `${peers.length} ${peers.length === 1 ? 'person' : 'people'} live · ${poolMeta.name}`
        : 'Sign in required for nearby presence & spaces'
    "
  >
    <template v-if="authed" #right>
      <button
        type="button"
        aria-label="Refresh Radar"
        class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        @click="void refreshRadar()"
      >
        <RefreshCw :class="cn('size-3.5', loadingPeers && 'animate-spin')" aria-hidden="true" />
        <span>Sync</span>
      </button>
    </template>

    <div
      v-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate v-else-if="!authed" next-path="/radar" />

    <div v-else class="space-y-4">
      <!-- Pool Switcher + View Switcher -->
      <div class="flex flex-wrap items-center gap-2">
        <NuxtLink
          to="/spaces"
          class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-secondary"
        >
          <MapPin v-if="poolMeta.kind === 'gps'" class="size-3.5 text-primary" aria-hidden="true" />
          <QrCode v-else class="size-3.5 text-primary" aria-hidden="true" />
          <span>{{ poolMeta.name }}</span>
        </NuxtLink>

        <NuxtLink
          :to="{ path: '/spaces', query: { mode: 'host' } }"
          class="theme-motion inline-flex min-h-10 items-center rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          Host a Space
        </NuxtLink>

        <div
          role="group"
          aria-label="Radar view"
          class="ml-auto inline-flex rounded-xl border border-border bg-secondary p-0.5"
        >
          <button
            v-for="v in (['swipe', 'grid'] as const)"
            :key="v"
            type="button"
            :aria-pressed="view === v"
            :class="
              cn(
                'theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium',
                view === v
                  ? 'bg-primary font-bold text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )
            "
            @click="manualView = v"
          >
            <Layers v-if="v === 'swipe'" class="size-3.5" />
            <LayoutGrid v-else class="size-3.5" />
            <span>{{ v === "swipe" ? "Swipe" : "Grid" }}</span>
          </button>
        </div>
      </div>

      <!-- Inline My Presence Card -->
      <section class="surface-card overflow-hidden">
        <button
          type="button"
          class="theme-motion flex w-full items-center gap-3 p-3.5 text-left hover:bg-secondary/40"
          @click="editingPresence = !editingPresence"
        >
          <CartoonAvatar
            :seed="state.identity?.avatarSeed || state.identity?.publicKeyHex || 'me-local'"
            :size="44"
            :fuzz="state.presence.anonymity"
            :config="state.identity?.avatarConfig"
            :image-url="state.identity?.avatarDataUrl"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-foreground">
                Your presence in {{ poolMeta.name }}
              </span>
              <span class="font-mono text-[11px] text-primary tabular-nums">
                {{ Math.round(state.presence.anonymity * 100) }}% blur
              </span>
            </div>
            <p class="truncate text-xs text-muted-foreground">
              “{{ state.presence.caption || "Tap to add a short status note" }}”
            </p>
          </div>
          <span class="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
            <SlidersHorizontal class="size-3.5" aria-hidden="true" />
            <span>{{ editingPresence ? "Hide" : "Edit" }}</span>
            <ChevronUp v-if="editingPresence" class="size-3.5" />
            <ChevronDown v-else class="size-3.5" />
          </span>
        </button>

        <div v-if="editingPresence" class="space-y-4 border-t border-border p-4">
          <div class="flex items-center gap-4">
            <CartoonAvatar
              :seed="state.identity?.avatarSeed || state.identity?.publicKeyHex || 'me-local'"
              :size="64"
              :fuzz="anonymityDraft"
              :config="state.identity?.avatarConfig"
              :image-url="state.identity?.avatarDataUrl"
            />
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-foreground">Avatar Fuzziness</span>
                <span class="font-mono text-muted-foreground tabular-nums">
                  {{ Math.round(anonymityDraft * 100) }}%
                </span>
              </div>
              <input
                v-model.number="anonymityPercent"
                type="range"
                min="0"
                max="100"
                step="5"
                aria-label="Anonymity blur level"
                class="w-full accent-[var(--color-primary)]"
              />
            </div>
          </div>

          <div class="space-y-2">
            <label for="radar-caption" class="block text-xs font-semibold text-foreground">
              Short caption
            </label>
            <input
              id="radar-caption"
              v-model="captionDraft"
              maxlength="60"
              placeholder="What brings you here right now?"
              class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
            />
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="idea in CAPTION_IDEAS"
                :key="idea"
                type="button"
                class="theme-motion rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-secondary-foreground hover:bg-secondary/80"
                @click="captionDraft = idea"
              >
                {{ idea }}
              </button>
            </div>
          </div>

          <button
            type="button"
            class="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft"
            @click="handleSavePresence"
          >
            <Check class="size-4" aria-hidden="true" />
            <span>Save Presence</span>
          </button>
        </div>
      </section>

      <div
        v-if="'offer' in poolMeta && poolMeta.offer?.active"
        class="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs"
      >
        <div class="flex min-w-0 items-center gap-2">
          <TicketPercent class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <p class="truncate font-medium text-foreground">
            <span class="font-bold text-primary">{{ poolMeta.offer.discountLabel }}</span>
            when matched visitors order together · {{ poolMeta.offer.title }}
          </p>
        </div>
        <span class="shrink-0 font-mono text-[11px] font-bold text-primary">
          {{ poolMeta.offer.code }}
        </span>
      </div>

      <div v-if="pendingMatches.length > 0" class="space-y-2">
        <PendingMatchCard v-for="m in pendingMatches" :key="m.id" :match="m" />
      </div>

      <div
        v-if="loadingPeers && peers.length === 0"
        class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
      >
        <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>Checking who is checked in here…</span>
      </div>

      <div v-else-if="peers.length === 0" class="surface-card space-y-2 p-8 text-center">
        <h2 class="font-display text-lg font-bold text-foreground">
          Nobody else checked into {{ poolMeta.name }} right now
        </h2>
        <p class="mx-auto max-w-sm text-sm text-muted-foreground">
          Presence is live only while visitors are checked in — no fake profiles, no expired
          posts. Invite others with a venue QR or try another space.
        </p>
        <div class="flex flex-wrap justify-center gap-4 pt-2 text-sm font-medium">
          <NuxtLink to="/spaces" class="text-primary hover:underline">
            Switch or join space
          </NuxtLink>
          <NuxtLink :to="{ path: '/spaces', query: { mode: 'host' } }" class="text-primary hover:underline">
            Host &amp; print QR →
          </NuxtLink>
        </div>
      </div>

      <div v-if="view === 'swipe' && current" class="mx-auto max-w-md space-y-3">
        <RadarCard
          :key="current.id"
          :peer="current"
          :hi-sent="Boolean(current.alreadySentByMe)"
          :hi-busy="sendingHiId === current.id"
          @say-hi="handleSayHi"
          @pass="handlePassCurrent"
        />
        <div class="flex items-center justify-between text-xs text-muted-foreground">
          <button
            type="button"
            :disabled="index === 0"
            class="theme-motion min-h-10 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
            @click="index = Math.max(0, index - 1)"
          >
            ← Previous
          </button>
          <span class="tabular-nums">
            {{ Math.min(index + 1, peers.length) }} of {{ peers.length }}
          </span>
          <button
            type="button"
            :disabled="index >= peers.length - 1"
            class="theme-motion min-h-10 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
            @click="index = Math.min(peers.length - 1, index + 1)"
          >
            Next →
          </button>
        </div>
      </div>

      <div
        v-if="view === 'grid' && peers.length > 0"
        class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <RadarGridCard
          v-for="p in peers"
          :key="p.id"
          :peer="p"
          :hi-sent="Boolean(p.alreadySentByMe)"
          :hi-busy="sendingHiId === p.id"
          @say-hi="handleSayHi"
        />
      </div>
    </div>
  </AppShell>
</template>
