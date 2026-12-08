<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  Bell,
  CheckCheck,
  Clock,
  Flame,
  Loader2,
  MapPin,
  MessagesSquare,
  Pencil,
  PenTool,
  QrCode,
  ScanLine,
  Trash2,
  WifiOff,
  X,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import ContactRequests from "~/components/matchbox/ContactRequests.vue";
import ActiveMatchCard from "~/components/matchbox/ActiveMatchCard.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import PendingMatchCard from "~/components/matchbox/PendingMatchCard.vue";
import PushNotificationsCard from "~/components/matchbox/PushNotificationsCard.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import CountdownBadge from "~/components/CountdownBadge.vue";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import SparkCodeModal from "~/components/drawcode/SparkCodeModal.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { removeCachedChat, writeCachedChatsSnapshot } from "~/utils/chat-cache";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { MAX_ACTIVE_MATCHES, useMatchbox } from "~/composables/useMatchbox";
import { useNotifications, type ChatSummaryRow } from "~/composables/useNotifications";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { hexToBytes, unpackBitmap } from "@dropnote/vision-core";
import { normalizeNoteLabel, validateTextNoLinks } from "@dropnote/contracts";
import { countdown, timeAgo } from "~~/shared/matchbox/time";

useSeoMeta({
  title: "Chats — DropNote",
  robots: "noindex",
});

type ChatRow = ChatSummaryRow;

function idleWarning(lastActivityAt: string): string | null {
  const daysIdle = (Date.now() - new Date(lastActivityAt).getTime()) / 86_400_000;
  const left = Math.ceil(30 - daysIdle);
  if (left > 7) return null;
  return left <= 1 ? "Drops today" : `Drops in ${left}d`;
}

function decodeDoodleThumb(hex: string): Uint8Array | null {
  try {
    return unpackBitmap(hexToBytes(hex), 64);
  } catch {
    return null;
  }
}

function defaultChatTitle(c: ChatRow): string {
  if (c.peer_name) return c.peer_name;
  if (c.kind === "contact") return `Contact · ${c.id.slice(0, 4)}`;
  const cleanLabel = normalizeNoteLabel(c.label);
  if (c.waiting_for_join) {
    return cleanLabel || (c.short_id ? `Note · ${c.short_id.toUpperCase()}` : "Pending Note");
  }
  return c.bound ? cleanLabel || "Matched Note" : `Stranger #${c.id.slice(0, 4)}`;
}

function chatTitle(c: ChatRow): string {
  const custom = c.custom_title?.trim();
  return custom || defaultChatTitle(c);
}

const { canAccessRadarSpaces } = useAuthed();
const anonToken = useAnonToken();
const isOnline = useOnlineStatus();
const { ready } = useDeviceIdentity();
const { state, activeMatches, pendingMatches, peer } = useMatchbox();
const {
  chatsSnapshot: chats,
  chatsLoaded,
  chatsError: loadError,
  unreadByChat,
  unreadMessagesCount,
  unreadEvents,
  pendingRequestsCount,
  syncChats,
  markEventRead,
  dismissEvent,
  markAllChatsAndEventsRead,
} = useNotifications();

const loading = computed(() => !chatsLoaded.value && chats.value.length === 0);
const confirmRemove = ref<ChatRow | null>(null);
const viewingSlip = ref<ChatRow | null>(null);
const editingNoteChat = ref<ChatRow | null>(null);
const editNoteDraft = ref("");
const savingNote = ref(false);
const renamingChat = ref<ChatRow | null>(null);
const renameDraft = ref("");
const savingRename = ref(false);
const removing = ref(false);

function openRenameChat(c: ChatRow) {
  renamingChat.value = c;
  renameDraft.value = c.custom_title ?? "";
}

async function handleSaveRename() {
  const target = renamingChat.value;
  if (!target || savingRename.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to rename this chat.");
    return;
  }
  const trimmed = renameDraft.value.trim();
  if (trimmed) {
    const linkCheck = validateTextNoLinks(trimmed);
    if (!linkCheck.ok) {
      toast.error(linkCheck.message);
      return;
    }
  }
  savingRename.value = true;
  try {
    const res = await apiClient.chats.rename({
      chatId: target.id,
      title: trimmed || null,
      anonToken: anonToken.value || undefined,
    });
    target.custom_title = res.custom_title;
    writeCachedChatsSnapshot(chats.value);
    renamingChat.value = null;
    toast.success(res.custom_title ? "Title updated" : "Restored default title");
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Failed to update title."));
  } finally {
    savingRename.value = false;
  }
}

function openEditNote(c: ChatRow) {
  editingNoteChat.value = c;
  editNoteDraft.value = c.opener || "";
}

async function handleSaveEditedNote() {
  if (!editingNoteChat.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update your secret note.");
    return;
  }
  const trimmed = editNoteDraft.value.trim();
  if (!trimmed || savingNote.value) return;
  savingNote.value = true;
  try {
    const res = await apiClient.notes.update({
      chatId: editingNoteChat.value.id,
      message: trimmed,
      anonToken: anonToken.value || undefined,
    });
    if (res.success) {
      editingNoteChat.value.opener = res.message;
      writeCachedChatsSnapshot(chats.value);
      editingNoteChat.value = null;
      toast.success("Secret note updated!");
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Failed to update note."));
  } finally {
    savingNote.value = false;
  }
}

const syncingManual = ref(false);

async function loadChats(manual = false) {
  if (manual) {
    if (syncingManual.value) return;
    syncingManual.value = true;
    try {
      const ok = await checkConnection();
      if (!ok) {
        toast.error("Still offline — check your mobile data or Wi-Fi.");
        return;
      }
      await syncChats();
      toast.success("Chats synced");
    } finally {
      syncingManual.value = false;
    }
    return;
  }
  await syncChats();
}

watch(
  [ready, anonToken],
  ([isReady]) => {
    if (!isReady) return;
    void loadChats();
  },
  { immediate: true },
);

async function doRemove() {
  const target = confirmRemove.value;
  if (!target) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to delete conversations.");
    return;
  }
  removing.value = true;
  try {
    await apiClient.contacts.remove({
      chatId: target.id,
      anonToken: anonToken.value || undefined,
    });
    removeCachedChat(target.id);
    chats.value = chats.value.filter((c) => c.id !== target.id);
    writeCachedChatsSnapshot(chats.value);
    confirmRemove.value = null;
    toast.success(target.kind === "contact" ? "Contact removed" : "Chat deleted");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Couldn't remove that chat."));
  } finally {
    removing.value = false;
  }
}

function unreadCountFor(chatId: string): number {
  return unreadByChat.value[chatId] ?? 0;
}

const contacts = computed(() => chats.value.filter((c) => c.kind === "contact"));
const activeNotes = computed(() =>
  chats.value.filter((c) => c.kind === "note" && !c.waiting_for_join),
);
const pendingNotes = computed(() =>
  chats.value.filter((c) => c.kind === "note" && c.waiting_for_join),
);

const requests = computed(() =>
  (state.value.waves ?? []).filter((w) => w.kind === "request" && w.status === "sent"),
);
const waitingWaves = computed(() =>
  (state.value.waves ?? []).filter((w) => w.kind === "wave" && w.status === "sent"),
);

const hasUnreadSummary = computed(
  () => unreadMessagesCount.value > 0 || unreadEvents.value.length > 0 || pendingRequestsCount.value > 0,
);

const hasAnyContent = computed(
  () =>
    chats.value.length > 0 ||
    unreadEvents.value.length > 0 ||
    (canAccessRadarSpaces.value &&
      (activeMatches.value.length > 0 ||
        pendingMatches.value.length > 0 ||
        requests.value.length > 0 ||
        waitingWaves.value.length > 0)),
);

const chatSections = computed(() => [
  {
    key: "contacts",
    title: `Contacts (${contacts.value.length})`,
    desc: "No countdown — kept while you both keep talking.",
    rows: contacts.value,
  },
  {
    key: "active",
    title: `Active Chats (${activeNotes.value.length})`,
    desc: "Live conversations — 48h Notes can be marked Keep if you both agree.",
    rows: activeNotes.value,
  },
  {
    key: "pending",
    title: `Pending Notes (${pendingNotes.value.length})`,
    desc: "Created and waiting for the other person to scan your DropCode or QR to join.",
    rows: pendingNotes.value,
  },
]);
</script>

<template>
  <AppShell title="Chats" subtitle="Notes, matches & kept conversations on this device">
    <template v-if="hasUnreadSummary" #right>
      <button
        type="button"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-2.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        title="Mark all chats & notifications as read"
        @click="markAllChatsAndEventsRead()"
      >
        <CheckCheck class="size-3.5 text-primary" aria-hidden="true" />
        <span class="hidden sm:inline">Mark read</span>
      </button>
    </template>

    <div class="space-y-6">
      <PushNotificationsCard variant="banner" />

      <section v-if="unreadEvents.length > 0" class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <p class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
            <Bell class="size-3.5" aria-hidden="true" />
            <span>Updates ({{ unreadEvents.length }})</span>
          </p>
          <button
            type="button"
            class="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            @click="markAllChatsAndEventsRead()"
          >
            Clear alerts
          </button>
        </div>
        <ul class="space-y-2">
          <li
            v-for="ev in unreadEvents"
            :key="ev.id"
            class="surface-card flex items-start justify-between gap-3 border-primary/30 p-3.5"
          >
            <NuxtLink
              :to="ev.url"
              class="min-w-0 flex-1 space-y-0.5"
              @click="markEventRead(ev.id)"
            >
              <p class="flex items-center gap-2 text-xs font-bold text-foreground">
                <span class="inline-block size-2 shrink-0 rounded-full bg-rose-600" aria-hidden="true" />
                <span class="truncate">{{ ev.title }}</span>
              </p>
              <p class="line-clamp-2 text-xs text-muted-foreground">{{ ev.body }}</p>
            </NuxtLink>
            <button
              type="button"
              aria-label="Dismiss notification"
              class="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
              @click="dismissEvent(ev.id)"
            >
              <X class="size-3.5" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>

      <ContactRequests @change="loadChats()" />

      <div
        v-if="!isOnline && hasAnyContent"
        class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
      >
        <div class="flex items-start gap-2.5">
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            Offline — showing chats saved on this device. Reconnect to sync new replies.
          </p>
        </div>
        <button
          type="button"
          :disabled="syncingManual"
          class="theme-motion inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground disabled:opacity-60"
          @click="loadChats(true)"
        >
          <Loader2 v-if="syncingManual" class="size-3.5 animate-spin" aria-hidden="true" />
          <span>{{ syncingManual ? "Checking…" : "Sync" }}</span>
        </button>
      </div>

      <div
        v-if="loading && !hasAnyContent"
        class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
      >
        <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>Loading chats…</span>
      </div>

      <OfflineFallbackCard
        v-else-if="!isOnline && !hasAnyContent"
        title="You are currently offline"
        description="Saved chats and Notes on this device appear here when cached. Connect to the internet to load or sync new messages."
        :retrying="syncingManual"
        @retry="loadChats(true)"
      />

      <div
        v-else-if="loadError && !hasAnyContent"
        class="surface-card space-y-3 p-6 text-center"
      >
        <p class="text-sm font-medium text-foreground">Connection interrupted</p>
        <p class="text-xs text-muted-foreground">{{ loadError }}</p>
        <button
          type="button"
          class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="loadChats()"
        >
          Retry
        </button>
      </div>

      <div v-else-if="!hasAnyContent" class="surface-card space-y-4 p-8 text-center">
        <MessagesSquare class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
        <div class="space-y-1">
          <p class="font-display text-lg font-bold text-foreground">No chats yet</p>
          <p class="mx-auto max-w-xs text-sm text-muted-foreground">
            Every Note you drop opens a pending chat right here until someone scans it and joins.
          </p>
        </div>
        <div class="flex flex-wrap justify-center gap-2 pt-1">
          <NuxtLink
            to="/"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            <Flame class="size-3.5" aria-hidden="true" />
            <span>Drop a Note</span>
          </NuxtLink>
          <NuxtLink
            to="/scan"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            <ScanLine class="size-3.5" aria-hidden="true" />
            <span>Scan a DropCode</span>
          </NuxtLink>
        </div>
      </div>

      <div v-else class="space-y-7">
        <template v-for="sec in chatSections" :key="sec.key">
          <section v-if="sec.rows.length > 0" class="space-y-2.5">
            <div>
              <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {{ sec.title }}
              </h2>
              <p class="text-xs text-muted-foreground">{{ sec.desc }}</p>
            </div>
            <ul class="space-y-3">
              <li
                v-for="c in sec.rows"
                :key="c.id"
                :class="[
                  'surface-card overflow-hidden',
                  unreadCountFor(c.id) > 0 ? 'border-primary/45' : '',
                ]"
              >
                <NuxtLink
                  :to="`/chat/${c.id}`"
                  class="theme-motion flex items-start gap-3 p-4 hover:bg-secondary/40"
                >
                  <div class="relative shrink-0">
                    <div
                      v-if="c.doodle_hex && decodeDoodleThumb(c.doodle_hex)"
                      class="size-11 overflow-hidden rounded-xl border border-border bg-zinc-900 p-1"
                    >
                      <BitmapCanvas
                        :bitmap="decodeDoodleThumb(c.doodle_hex)!"
                        :grid-size="64"
                        pixel-color="#e5e0d5"
                        bg-color="#171615"
                        :show-border="false"
                        fluid
                        class="h-full w-full"
                      />
                    </div>
                    <span
                      v-else
                      class="grid size-11 place-items-center rounded-xl border border-border bg-secondary text-primary"
                    >
                      <Clock v-if="c.waiting_for_join" class="size-5" aria-hidden="true" />
                      <MessagesSquare v-else class="size-5" aria-hidden="true" />
                    </span>
                    <span
                      v-if="unreadCountFor(c.id) > 0"
                      class="absolute -top-1 -right-1 size-3 rounded-full bg-rose-600 ring-2 ring-background"
                      aria-hidden="true"
                    />
                  </div>

                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate font-display text-sm font-bold text-foreground">
                        {{ chatTitle(c) }}
                      </span>
                      <div class="flex shrink-0 items-center gap-1.5">
                        <span
                          v-if="unreadCountFor(c.id) > 0"
                          class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold leading-none text-white tabular-nums"
                        >
                          {{ unreadCountFor(c.id) > 99 ? "99+" : unreadCountFor(c.id) }}
                        </span>
                        <span
                          v-if="c.peer_left"
                          class="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400"
                        >
                          Left chat
                        </span>
                        <template v-else-if="c.kind === 'contact'">
                          <span
                            v-if="idleWarning(c.last_activity_at)"
                            class="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-destructive"
                          >
                            {{ idleWarning(c.last_activity_at) }}
                          </span>
                          <span
                            v-else
                            class="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                          >
                            Kept
                          </span>
                        </template>
                        <CountdownBadge v-else-if="c.expires_at" :expires-at="c.expires_at" />
                        <span
                          v-else-if="c.kind === 'note' && c.waiting_for_join"
                          class="shrink-0 rounded-full bg-pulse/10 px-2.5 py-0.5 text-[10px] font-semibold text-pulse ring-1 ring-pulse/20"
                        >
                          48h on join
                        </span>
                      </div>
                    </div>

                    <p
                      v-if="c.last_body"
                      :class="[
                        'line-clamp-1 text-sm',
                        unreadCountFor(c.id) > 0 ? 'font-medium text-foreground' : 'text-muted-foreground',
                      ]"
                    >
                      <span v-if="c.last_from_me" class="font-medium text-foreground/75">You: </span>
                      {{ c.last_body }}
                    </p>
                    <p v-else class="line-clamp-1 text-sm italic text-muted-foreground">
                      {{ c.opener ? `“${c.opener}”` : "No messages yet." }}
                    </p>

                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px]">
                      <span
                        v-if="c.peer_left"
                        class="font-medium text-amber-600 dark:text-amber-400"
                      >
                        Other person left · read-only history
                      </span>
                      <span
                        v-else-if="c.kind === 'note'"
                        :class="
                          c.waiting_for_join
                            ? 'font-semibold text-amber-500 dark:text-amber-400'
                            : 'font-semibold text-primary'
                        "
                      >
                        {{
                          c.waiting_for_join
                            ? "Pending · waiting for someone to scan & join"
                            : "Connected"
                        }}
                      </span>
                      <span
                        v-if="c.radius_m"
                        class="inline-flex items-center gap-1 text-muted-foreground"
                      >
                        <MapPin class="size-3 text-primary" aria-hidden="true" />
                        <span>
                          {{ c.location_label ? `${c.location_label} · ` : "" }}
                          {{ c.radius_m >= 1000 ? `${c.radius_m / 1000} km` : `${c.radius_m} m` }}
                          lock
                        </span>
                      </span>
                    </div>
                  </div>
                </NuxtLink>

                <div class="flex items-center border-t border-border/80 bg-secondary/20">
                  <button
                    v-if="c.kind === 'note' && c.role === 'a' && !!c.short_id"
                    type="button"
                    class="flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    @click="viewingSlip = c"
                  >
                    <template v-if="c.doodle_hex">
                      <PenTool class="size-3.5 text-primary" aria-hidden="true" />
                      <span>Show DropCode</span>
                    </template>
                    <template v-else>
                      <QrCode class="size-3.5 text-primary" aria-hidden="true" />
                      <span>Show QR</span>
                    </template>
                  </button>
                  <button
                    v-if="c.kind === 'note' && c.role === 'a' && c.waiting_for_join"
                    type="button"
                    class="flex items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    @click="openEditNote(c)"
                  >
                    <Pencil class="size-3.5 text-primary" aria-hidden="true" />
                    <span>Edit note</span>
                  </button>
                  <button
                    type="button"
                    class="flex items-center gap-1.5 px-3 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    @click="openRenameChat(c)"
                  >
                    <Pencil class="size-3.5 text-primary" aria-hidden="true" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    class="ml-auto flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-destructive"
                    @click="confirmRemove = c"
                  >
                    <Trash2 class="size-3.5" aria-hidden="true" />
                    <span>
                      {{
                        c.kind === "contact"
                          ? "Remove"
                          : c.waiting_for_join
                            ? "Cancel note"
                            : "Delete"
                      }}
                    </span>
                  </button>
                </div>
              </li>
            </ul>
          </section>
        </template>

        <section
          v-if="canAccessRadarSpaces && (activeMatches.length > 0 || pendingMatches.length > 0)"
          class="space-y-3"
        >
          <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Radar Matches · {{ activeMatches.length }} of {{ MAX_ACTIVE_MATCHES }}
          </h2>
          <ActiveMatchCard v-for="m in activeMatches" :key="m.id" :match="m" />
          <PendingMatchCard v-for="m in pendingMatches" :key="m.id" :match="m" />
        </section>

        <section v-if="canAccessRadarSpaces && requests.length > 0" class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Message requests sent
          </h2>
          <div v-for="r in requests" :key="r.id" class="surface-card p-4">
            <p class="text-sm font-medium">{{ peer(r.peerId)?.displayHint ?? r.peerId }}</p>
            <p class="mt-1 text-xs text-muted-foreground">“{{ r.note }}”</p>
            <p class="mt-2 text-[11px] text-muted-foreground">
              Sent {{ timeAgo(r.sentAt) }} · refunds in {{ countdown(r.sentAt + 24 * 3600 * 1000) }}
            </p>
          </div>
        </section>

        <section v-if="canAccessRadarSpaces && waitingWaves.length > 0" class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Waves waiting
          </h2>
          <div
            v-for="w in waitingWaves"
            :key="w.id"
            class="surface-card flex items-center gap-3 p-4"
          >
            <CartoonAvatar
              :seed="peer(w.peerId)?.avatarSeed ?? w.peerId"
              :size="40"
              :fuzz="peer(w.peerId)?.anonymity ?? 0"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">
                {{ peer(w.peerId)?.displayHint ?? w.peerId }}
              </p>
              <p class="text-xs text-muted-foreground">
                Wave sent {{ timeAgo(w.sentAt) }} · refunds in
                {{ countdown(w.sentAt + 24 * 3600 * 1000) }}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>

    <BaseModal
      :open="Boolean(confirmRemove)"
      label="Confirm remove conversation"
      variant="sheet"
      backdrop-class="bg-black/70 backdrop-blur-sm"
      panel-class="space-y-4 p-5"
      :close-on-backdrop="!removing"
      @close="!removing && (confirmRemove = null)"
    >
      <template v-if="confirmRemove">
        <div class="space-y-1">
          <h3 class="font-display text-lg font-bold text-foreground">
            {{
              confirmRemove.kind === "contact"
                ? "Remove this contact?"
                : confirmRemove.waiting_for_join
                  ? "Cancel this pending Note?"
                  : "Delete this chat?"
            }}
          </h3>
          <p class="text-xs leading-relaxed text-muted-foreground">
            {{
              confirmRemove.waiting_for_join
                ? "This removes the pending chat and its Note permanently."
                : confirmRemove.peer_left
                  ? "Since the other person already left, deleting this removes the conversation permanently."
                  : "This deletes only your copy of the conversation. The other person will see that you left until they delete theirs or the timer expires."
            }}
          </p>
        </div>
        <div class="space-y-2">
          <button
            type="button"
            :disabled="removing"
            class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-sm font-semibold text-destructive disabled:opacity-50"
            @click="doRemove"
          >
            <Loader2 v-if="removing" class="size-4 animate-spin" aria-hidden="true" />
            <Trash2 v-else class="size-4" aria-hidden="true" />
            <span>Yes, remove</span>
          </button>
          <button
            type="button"
            :disabled="removing"
            class="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
            @click="confirmRemove = null"
          >
            Cancel
          </button>
        </div>
      </template>
    </BaseModal>

    <SparkCodeModal
      v-if="viewingSlip && viewingSlip.short_id"
      :open="true"
      :short-id="viewingSlip.short_id"
      :doodle-hex="viewingSlip.doodle_hex"
      :title="normalizeNoteLabel(viewingSlip.label)"
      :message="viewingSlip.opener"
      @close="viewingSlip = null"
    />

    <BaseModal
      :open="editingNoteChat !== null"
      label="Edit Secret Note"
      variant="dialog"
      panel-class="max-w-md p-5 space-y-4"
      @close="editingNoteChat = null"
    >
      <div class="space-y-1">
        <h3 class="font-display text-base font-bold text-foreground">Edit Secret Note</h3>
        <p class="text-xs text-muted-foreground">
          Update the secret note revealed when someone unlocks your Note.
        </p>
      </div>
      <div class="space-y-1.5">
        <textarea
          v-model="editNoteDraft"
          rows="4"
          maxlength="280"
          placeholder="Write your secret note…"
          class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
        />
        <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Max 280 characters</span>
          <span>{{ editNoteDraft.length }}/280</span>
        </div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-border">
        <button
          type="button"
          class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="editingNoteChat = null"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="!editNoteDraft.trim() || savingNote"
          class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          @click="handleSaveEditedNote"
        >
          {{ savingNote ? "Saving…" : "Save Note" }}
        </button>
      </div>
    </BaseModal>

    <BaseModal
      :open="renamingChat !== null"
      label="Rename conversation"
      variant="dialog"
      panel-class="max-w-md p-5 space-y-4"
      @close="renamingChat = null"
    >
      <div class="space-y-1">
        <h3 class="font-display text-base font-bold text-foreground">Rename privately</h3>
        <p class="text-xs text-muted-foreground">
          Only visible to you. Leave blank to restore the default title.
        </p>
      </div>
      <div class="space-y-1.5">
        <input
          v-model="renameDraft"
          type="text"
          maxlength="60"
          :placeholder="renamingChat ? defaultChatTitle(renamingChat) : 'Custom title…'"
          class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
          @keydown.enter.prevent="handleSaveRename"
        />
        <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Synced across your devices</span>
          <span>{{ renameDraft.length }}/60</span>
        </div>
      </div>
      <div class="flex justify-end gap-2 border-t border-border pt-2">
        <button
          type="button"
          class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="renamingChat = null"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="savingRename"
          class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          @click="handleSaveRename"
        >
          {{ savingRename ? "Saving…" : renameDraft.trim() ? "Save title" : "Reset title" }}
        </button>
      </div>
    </BaseModal>
  </AppShell>
</template>
