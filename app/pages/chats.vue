<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Loader2,
  MapPin,
  MessagesSquare,
  MoreVertical,
  Pencil,
  PenTool,
  QrCode,
  ScanLine,
  Trash2,
  Users,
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
type ActiveTab = "chats" | "contacts";

function autoDeleteLabel(c: ChatRow): string | null {
  if (c.kind === "contact" || c.my_keep || !c.auto_delete_at) return null;
  const diffMs = Date.parse(c.auto_delete_at) - Date.now();
  if (!Number.isFinite(diffMs)) return null;
  const daysLeft = Math.ceil(diffMs / 86_400_000);
  if (daysLeft <= 1) return "Deletes today";
  return `Deletes in ${daysLeft}d`;
}

const doodleThumbCache = new Map<string, Uint8Array | null>();
const MAX_DOODLE_THUMB_CACHE = 200;

function decodeDoodleThumb(hex: string): Uint8Array | null {
  if (doodleThumbCache.has(hex)) {
    return doodleThumbCache.get(hex) ?? null;
  }
  let unpacked: Uint8Array | null = null;
  try {
    unpacked = unpackBitmap(hexToBytes(hex), 64);
  } catch {
    unpacked = null;
  }
  if (doodleThumbCache.size >= MAX_DOODLE_THUMB_CACHE) {
    const firstKey = doodleThumbCache.keys().next().value;
    if (firstKey !== undefined) doodleThumbCache.delete(firstKey);
  }
  doodleThumbCache.set(hex, unpacked);
  return unpacked;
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
const activeTab = ref<ActiveTab>("chats");
const showingArchive = ref(false);
const selectMode = ref(false);
const selectedArchiveIds = ref<string[]>([]);
const batchBusy = ref(false);
const confirmBatchDeleteOpen = ref(false);

const menuChat = ref<ChatRow | null>(null);
const confirmRemove = ref<ChatRow | null>(null);
const viewingSlip = ref<ChatRow | null>(null);
const editingNoteChat = ref<ChatRow | null>(null);
const editNoteDraft = ref("");
const savingNote = ref(false);
const renamingChat = ref<ChatRow | null>(null);
const renameDraft = ref("");
const savingRename = ref(false);
const removing = ref(false);
const archivingId = ref<string | null>(null);

function openMenu(c: ChatRow) {
  menuChat.value = c;
}

function openRenameChat(c: ChatRow) {
  menuChat.value = null;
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
  menuChat.value = null;
  editingNoteChat.value = c;
  editNoteDraft.value = c.opener || "";
}

function openSlip(c: ChatRow) {
  menuChat.value = null;
  viewingSlip.value = c;
}

function openRemoveConfirm(c: ChatRow) {
  menuChat.value = null;
  confirmRemove.value = c;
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

async function handleToggleArchive(c: ChatRow, archive: boolean) {
  menuChat.value = null;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update archive status.");
    return;
  }
  archivingId.value = c.id;
  try {
    const res = await apiClient.chats.archive({
      chatIds: [c.id],
      archived: archive,
      anonToken: anonToken.value || undefined,
    });
    if (res.updatedIds.includes(c.id)) {
      const nowIso = new Date().toISOString();
      c.archived = archive;
      c.auto_archived = false;
      c.archived_at = archive ? nowIso : null;
      if (!archive && c.kind !== "contact" && !c.my_keep) {
        c.auto_delete_at = new Date(Date.now() + 30 * 86_400_000).toISOString();
      }
      writeCachedChatsSnapshot(chats.value);
      toast.success(
        archive
          ? "Chat archived"
          : c.kind === "contact"
            ? "Restored to Contacts"
            : "Restored to Chats",
      );
      void syncChats({ force: true });
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Failed to update archive status."));
  } finally {
    archivingId.value = null;
  }
}

function exitArchiveView() {
  showingArchive.value = false;
  selectMode.value = false;
  selectedArchiveIds.value = [];
}

function toggleSelectMode() {
  selectMode.value = !selectMode.value;
  selectedArchiveIds.value = [];
}

function toggleArchiveSelection(chatId: string) {
  if (selectedArchiveIds.value.includes(chatId)) {
    selectedArchiveIds.value = selectedArchiveIds.value.filter((id) => id !== chatId);
  } else {
    selectedArchiveIds.value = [...selectedArchiveIds.value, chatId];
  }
}

const allArchivedSelected = computed(
  () =>
    archivedChats.value.length > 0 &&
    selectedArchiveIds.value.length === archivedChats.value.length,
);

function toggleSelectAllArchived() {
  if (allArchivedSelected.value) {
    selectedArchiveIds.value = [];
  } else {
    selectedArchiveIds.value = archivedChats.value.map((c) => c.id);
  }
}

async function handleBatchRestore() {
  const ids = [...selectedArchiveIds.value];
  if (ids.length === 0 || batchBusy.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to restore chats.");
    return;
  }
  batchBusy.value = true;
  try {
    const res = await apiClient.chats.archive({
      chatIds: ids,
      archived: false,
      anonToken: anonToken.value || undefined,
    });
    const updatedSet = new Set(res.updatedIds);
    const nowIso = new Date().toISOString();
    const freshDeleteIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
    for (const c of chats.value) {
      if (!updatedSet.has(c.id)) continue;
      c.archived = false;
      c.auto_archived = false;
      c.archived_at = null;
      if (c.kind !== "contact" && !c.my_keep) {
        c.auto_delete_at = freshDeleteIso;
      }
      void nowIso;
    }
    writeCachedChatsSnapshot(chats.value);
    selectedArchiveIds.value = [];
    selectMode.value = false;
    toast.success(
      res.updatedIds.length === 1
        ? "1 chat restored"
        : `${res.updatedIds.length} chats restored`,
    );
    void syncChats({ force: true });
    if (archivedChats.value.length === 0) {
      showingArchive.value = false;
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Couldn't restore selected chats."));
  } finally {
    batchBusy.value = false;
  }
}

async function handleConfirmBatchDelete() {
  const ids = [...selectedArchiveIds.value];
  if (ids.length === 0 || batchBusy.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to delete chats.");
    return;
  }
  batchBusy.value = true;
  try {
    const res = await apiClient.chats.batchLeave({
      chatIds: ids,
      anonToken: anonToken.value || undefined,
    });
    const removedSet = new Set(res.removedIds);
    for (const id of removedSet) {
      removeCachedChat(id);
    }
    chats.value = chats.value.filter((c) => !removedSet.has(c.id));
    writeCachedChatsSnapshot(chats.value);
    selectedArchiveIds.value = [];
    selectMode.value = false;
    confirmBatchDeleteOpen.value = false;
    toast.success(
      res.removedIds.length === 1
        ? "1 chat deleted"
        : `${res.removedIds.length} chats deleted`,
    );
    if (archivedChats.value.length === 0) {
      showingArchive.value = false;
    }
  } catch (err: unknown) {
    toast.error(sanitizeErrorMessage(err, "Couldn't delete selected chats."));
  } finally {
    batchBusy.value = false;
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
      await syncChats({ force: true, bypassFingerprint: true });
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
    if (showingArchive.value && archivedChats.value.length === 0) {
      showingArchive.value = false;
      selectMode.value = false;
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Couldn't remove that chat."));
  } finally {
    removing.value = false;
  }
}

function unreadCountFor(chatId: string): number {
  return unreadByChat.value[chatId] ?? 0;
}

const contacts = computed(() =>
  chats.value.filter((c) => c.kind === "contact" && !c.archived),
);
const activeNotes = computed(() =>
  chats.value.filter((c) => c.kind === "note" && !c.waiting_for_join && !c.archived),
);
const pendingNotes = computed(() =>
  chats.value.filter((c) => c.kind === "note" && c.waiting_for_join && !c.archived),
);
const archivedChats = computed(() => chats.value.filter((c) => c.archived));

watch(archivedChats, (rows) => {
  const validIds = new Set(rows.map((r) => r.id));
  if (selectedArchiveIds.value.some((id) => !validIds.has(id))) {
    selectedArchiveIds.value = selectedArchiveIds.value.filter((id) => validIds.has(id));
  }
});

const activeChatsTabCount = computed(
  () => activeNotes.value.length + pendingNotes.value.length,
);

const contactsUnreadCount = computed(() =>
  contacts.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
);

const chatsUnreadCount = computed(
  () =>
    activeNotes.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0) +
    pendingNotes.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
);

const archivedUnreadCount = computed(() =>
  archivedChats.value.reduce((sum, c) => sum + unreadCountFor(c.id), 0),
);

const requests = computed(() =>
  (state.value.waves ?? []).filter((w) => w.kind === "request" && w.status === "sent"),
);
const waitingWaves = computed(() =>
  (state.value.waves ?? []).filter((w) => w.kind === "wave" && w.status === "sent"),
);

const hasUnreadSummary = computed(
  () =>
    unreadMessagesCount.value > 0 ||
    unreadEvents.value.length > 0 ||
    pendingRequestsCount.value > 0,
);

const hasRadarContent = computed(
  () =>
    canAccessRadarSpaces.value &&
    (activeMatches.value.length > 0 ||
      pendingMatches.value.length > 0 ||
      requests.value.length > 0 ||
      waitingWaves.value.length > 0),
);

const hasAnyContent = computed(
  () => chats.value.length > 0 || unreadEvents.value.length > 0 || hasRadarContent.value,
);

const activeChatSections = computed(() => [
  {
    key: "active",
    title: `Active Chats (${activeNotes.value.length})`,
    rows: activeNotes.value,
  },
  {
    key: "pending",
    title: `Pending Notes (${pendingNotes.value.length})`,
    rows: pendingNotes.value,
  },
]);
</script>

<template>
  <AppShell title="Chats" subtitle="Conversations, pending notes & kept contacts">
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

    <div class="space-y-4">
      <PushNotificationsCard v-if="!showingArchive" variant="banner" />

      <!-- Top-level segmented tabs: Chats | Contacts -->
      <div
        v-if="!showingArchive"
        role="tablist"
        aria-label="Chat categories"
        class="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-secondary/40 p-1"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'chats'"
          :class="[
            'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
            activeTab === 'chats'
              ? 'bg-background text-foreground shadow-soft'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="activeTab = 'chats'"
        >
          <MessagesSquare class="size-3.5" aria-hidden="true" />
          <span>Chats</span>
          <span
            v-if="chatsUnreadCount > 0"
            class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
          >
            {{ chatsUnreadCount > 99 ? "99+" : chatsUnreadCount }}
          </span>
          <span
            v-else-if="activeChatsTabCount > 0"
            class="text-[11px] font-medium text-muted-foreground tabular-nums"
          >
            {{ activeChatsTabCount }}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'contacts'"
          :class="[
            'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
            activeTab === 'contacts'
              ? 'bg-background text-foreground shadow-soft'
              : 'text-muted-foreground hover:text-foreground',
          ]"
          @click="activeTab = 'contacts'"
        >
          <Users class="size-3.5" aria-hidden="true" />
          <span>Contacts</span>
          <span
            v-if="pendingRequestsCount + contactsUnreadCount > 0"
            class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
          >
            {{
              pendingRequestsCount + contactsUnreadCount > 99
                ? "99+"
                : pendingRequestsCount + contactsUnreadCount
            }}
          </span>
          <span
            v-else-if="contacts.length > 0"
            class="text-[11px] font-medium text-muted-foreground tabular-nums"
          >
            {{ contacts.length }}
          </span>
        </button>
      </div>

      <!-- Updates banner -->
      <section v-if="!showingArchive && unreadEvents.length > 0" class="space-y-2">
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
            class="surface-card flex items-start justify-between gap-3 border-primary/30 p-3"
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

      <!-- Pending contact requests alert shortcut when viewing Chats tab -->
      <button
        v-if="!showingArchive && activeTab === 'chats' && pendingRequestsCount > 0"
        type="button"
        class="surface-card flex w-full items-center justify-between gap-3 border-primary/35 bg-primary/5 px-3.5 py-2.5 text-left hover:bg-primary/10"
        @click="activeTab = 'contacts'"
      >
        <div class="flex items-center gap-2.5">
          <span class="grid size-8 place-items-center rounded-xl bg-primary/15 text-primary">
            <Users class="size-4" aria-hidden="true" />
          </span>
          <div class="text-xs">
            <p class="font-semibold text-foreground">
              {{ pendingRequestsCount }} pending contact
              {{ pendingRequestsCount === 1 ? "request" : "requests" }}
            </p>
            <p class="text-[11px] text-muted-foreground">Tap to review in Contacts</p>
          </div>
        </div>
        <ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
      </button>

      <!-- Offline banner -->
      <div
        v-if="!isOnline && hasAnyContent"
        class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3 text-xs text-foreground"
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
          class="theme-motion inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground disabled:opacity-60"
          @click="loadChats(true)"
        >
          <Loader2 v-if="syncingManual" class="size-3.5 animate-spin" aria-hidden="true" />
          <span>{{ syncingManual ? "Checking…" : "Sync" }}</span>
        </button>
      </div>

      <!-- Loading / Offline / Error states -->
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

      <!-- In-place Archived Chats View -->
      <section v-else-if="showingArchive" class="space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
              @click="exitArchiveView"
            >
              <ArrowLeft class="size-3.5" aria-hidden="true" />
              <span>Chats</span>
            </button>
            <h2 class="font-display text-base font-bold text-foreground">
              Archived ({{ archivedChats.length }})
            </h2>
          </div>
          <button
            v-if="archivedChats.length > 0"
            type="button"
            class="min-h-9 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
            @click="toggleSelectMode"
          >
            {{ selectMode ? "Done" : "Select" }}
          </button>
        </div>

        <div class="surface-card flex items-start gap-2.5 border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
          <Info class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            Inactive chats and pending notes are automatically deleted after
            <strong class="font-semibold text-foreground">30 days</strong> of inactivity.
            Kept contacts stay until you delete them.
          </p>
        </div>

        <div
          v-if="selectMode && archivedChats.length > 0"
          class="surface-card flex flex-wrap items-center justify-between gap-2 p-2.5"
        >
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground hover:bg-secondary"
            @click="toggleSelectAllArchived"
          >
            <span
              :class="[
                'grid size-4 place-items-center rounded border',
                allArchivedSelected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background',
              ]"
            >
              <Check v-if="allArchivedSelected" class="size-3" :stroke-width="3" />
            </span>
            <span>{{ allArchivedSelected ? "Deselect all" : "Select all" }}</span>
          </button>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              :disabled="selectedArchiveIds.length === 0 || batchBusy"
              class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-40"
              @click="handleBatchRestore"
            >
              <ArchiveRestore class="size-3.5 text-primary" aria-hidden="true" />
              <span>Restore ({{ selectedArchiveIds.length }})</span>
            </button>
            <button
              type="button"
              :disabled="selectedArchiveIds.length === 0 || batchBusy"
              class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-destructive/35 bg-destructive/12 px-3 text-xs font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-40"
              @click="confirmBatchDeleteOpen = true"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
              <span>Delete ({{ selectedArchiveIds.length }})</span>
            </button>
          </div>
        </div>

        <div
          v-if="archivedChats.length === 0"
          class="surface-card space-y-2 p-8 text-center"
        >
          <Archive class="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
          <p class="text-sm font-semibold text-foreground">Archive is empty</p>
          <p class="text-xs text-muted-foreground">
            Chats inactive for 7 days or archived by you appear here.
          </p>
        </div>

        <ul v-else class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card">
          <li
            v-for="c in archivedChats"
            :key="c.id"
            class="theme-motion flex items-center gap-2.5 px-3 py-2.5 hover:bg-secondary/35"
          >
            <button
              v-if="selectMode"
              type="button"
              class="flex min-w-0 flex-1 items-center gap-3 text-left"
              @click="toggleArchiveSelection(c.id)"
            >
              <span
                :class="[
                  'grid size-5 shrink-0 place-items-center rounded-md border',
                  selectedArchiveIds.includes(c.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background',
                ]"
              >
                <Check
                  v-if="selectedArchiveIds.includes(c.id)"
                  class="size-3.5"
                  :stroke-width="3"
                />
              </span>
              <div class="relative shrink-0">
                <div
                  v-if="c.doodle_hex && decodeDoodleThumb(c.doodle_hex)"
                  class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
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
                  class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground"
                >
                  <Clock v-if="c.waiting_for_join" class="size-4" aria-hidden="true" />
                  <Archive v-else class="size-4" aria-hidden="true" />
                </span>
              </div>
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate font-display text-sm font-bold text-foreground">
                    {{ chatTitle(c) }}
                  </span>
                  <span class="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                    {{ timeAgo(Date.parse(c.last_at)) }}
                  </span>
                </div>
                <p class="line-clamp-1 text-xs text-muted-foreground">
                  <span v-if="c.last_body">
                    <span v-if="c.last_from_me" class="font-medium text-foreground/75">You: </span>
                    {{ c.last_body }}
                  </span>
                  <span v-else class="italic">{{ c.opener ? `“${c.opener}”` : "No messages yet." }}</span>
                </p>
                <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    v-if="c.kind === 'contact' || c.my_keep"
                    class="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary"
                  >
                    Kept
                  </span>
                  <span
                    v-else-if="autoDeleteLabel(c)"
                    class="rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-600 dark:text-amber-400"
                  >
                    {{ autoDeleteLabel(c) }}
                  </span>
                  <span
                    v-if="c.waiting_for_join"
                    class="rounded-full bg-secondary px-2 py-0.5 font-medium text-muted-foreground"
                  >
                    Pending
                  </span>
                  <span
                    v-if="c.peer_left"
                    class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
                  >
                    Left chat
                  </span>
                </div>
              </div>
            </button>

            <template v-else>
              <NuxtLink :to="`/chat/${c.id}`" class="flex min-w-0 flex-1 items-center gap-3">
                <div class="relative shrink-0">
                  <div
                    v-if="c.doodle_hex && decodeDoodleThumb(c.doodle_hex)"
                    class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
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
                    class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground"
                  >
                    <Clock v-if="c.waiting_for_join" class="size-4" aria-hidden="true" />
                    <Archive v-else class="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate font-display text-sm font-bold text-foreground">
                      {{ chatTitle(c) }}
                    </span>
                    <span class="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                      {{ timeAgo(Date.parse(c.last_at)) }}
                    </span>
                  </div>
                  <p class="line-clamp-1 text-xs text-muted-foreground">
                    <span v-if="c.last_body">
                      <span v-if="c.last_from_me" class="font-medium text-foreground/75">You: </span>
                      {{ c.last_body }}
                    </span>
                    <span v-else class="italic">{{ c.opener ? `“${c.opener}”` : "No messages yet." }}</span>
                  </p>
                  <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      v-if="c.kind === 'contact' || c.my_keep"
                      class="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary"
                    >
                      Kept
                    </span>
                    <span
                      v-else-if="autoDeleteLabel(c)"
                      class="rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-600 dark:text-amber-400"
                    >
                      {{ autoDeleteLabel(c) }}
                    </span>
                    <span
                      v-if="c.waiting_for_join"
                      class="rounded-full bg-secondary px-2 py-0.5 font-medium text-muted-foreground"
                    >
                      Pending
                    </span>
                    <span
                      v-if="c.peer_left"
                      class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
                    >
                      Left chat
                    </span>
                  </div>
                </div>
              </NuxtLink>
              <button
                type="button"
                :disabled="archivingId === c.id"
                class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-primary disabled:opacity-40"
                title="Restore chat"
                aria-label="Restore chat"
                @click="handleToggleArchive(c, false)"
              >
                <Loader2 v-if="archivingId === c.id" class="size-4 animate-spin" aria-hidden="true" />
                <ArchiveRestore v-else class="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                aria-label="Chat actions"
                @click="openMenu(c)"
              >
                <MoreVertical class="size-4" aria-hidden="true" />
              </button>
            </template>
          </li>
        </ul>
      </section>

      <!-- Contacts Tab -->
      <div v-else-if="activeTab === 'contacts'" class="space-y-5">
        <ContactRequests @change="loadChats()" />

        <div
          v-if="contacts.length === 0"
          class="surface-card space-y-3 p-8 text-center"
        >
          <Users class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
          <div class="space-y-1">
            <p class="font-display text-base font-bold text-foreground">No kept contacts yet</p>
            <p class="mx-auto max-w-xs text-xs text-muted-foreground">
              Tap <strong>Keep</strong> inside any chat. When both of you agree, it moves here and
              is exempt from auto-archive and auto-delete.
            </p>
          </div>
        </div>

        <ul
          v-else
          class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card"
        >
          <li
            v-for="c in contacts"
            :key="c.id"
            class="theme-motion flex items-center gap-2.5 px-3 py-2.5 hover:bg-secondary/35"
          >
            <NuxtLink :to="`/chat/${c.id}`" class="flex min-w-0 flex-1 items-center gap-3">
              <div class="relative shrink-0">
                <div
                  v-if="c.doodle_hex && decodeDoodleThumb(c.doodle_hex)"
                  class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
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
                  class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-primary"
                >
                  <Users class="size-4" aria-hidden="true" />
                </span>
                <span
                  v-if="unreadCountFor(c.id) > 0"
                  class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-rose-600 ring-2 ring-background"
                  aria-hidden="true"
                />
              </div>

              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate font-display text-sm font-bold text-foreground">
                    {{ chatTitle(c) }}
                  </span>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <span
                      v-if="unreadCountFor(c.id) > 0"
                      class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
                    >
                      {{ unreadCountFor(c.id) > 99 ? "99+" : unreadCountFor(c.id) }}
                    </span>
                    <span class="text-[10px] text-muted-foreground tabular-nums">
                      {{ timeAgo(Date.parse(c.last_at)) }}
                    </span>
                  </div>
                </div>
                <p
                  :class="[
                    'line-clamp-1 text-xs',
                    unreadCountFor(c.id) > 0 ? 'font-medium text-foreground' : 'text-muted-foreground',
                  ]"
                >
                  <template v-if="c.last_body">
                    <span v-if="c.last_from_me" class="font-medium text-foreground/75">You: </span>
                    {{ c.last_body }}
                  </template>
                  <span v-else class="italic">No messages yet.</span>
                </p>
                <div v-if="c.peer_left" class="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Left chat · read-only history
                </div>
              </div>
            </NuxtLink>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="Contact actions"
              @click="openMenu(c)"
            >
              <MoreVertical class="size-4" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>

      <!-- Chats Tab (Default) -->
      <div v-else class="space-y-5">
        <!-- WhatsApp-style Archived row at top of Chats tab -->
        <button
          v-if="archivedChats.length > 0"
          type="button"
          class="surface-card theme-motion flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-secondary/40"
          @click="showingArchive = true"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
              <Archive class="size-4" aria-hidden="true" />
            </span>
            <div class="min-w-0">
              <p class="flex items-center gap-2 text-sm font-bold text-foreground">
                <span>Archived</span>
                <span class="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
                  {{ archivedChats.length }}
                </span>
              </p>
              <p class="truncate text-[11px] text-muted-foreground">
                Auto-deletes inactive chats after 30 days
              </p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <span
              v-if="archivedUnreadCount > 0"
              class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-bold text-muted-foreground tabular-nums"
            >
              {{ archivedUnreadCount > 99 ? "99+" : archivedUnreadCount }}
            </span>
            <ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
          </div>
        </button>

        <div
          v-if="activeNotes.length === 0 && pendingNotes.length === 0 && !hasRadarContent"
          class="surface-card space-y-4 p-8 text-center"
        >
          <MessagesSquare class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
          <div class="space-y-1">
            <p class="font-display text-lg font-bold text-foreground">
              {{ archivedChats.length > 0 ? "No active chats" : "No chats yet" }}
            </p>
            <p class="mx-auto max-w-xs text-sm text-muted-foreground">
              {{
                archivedChats.length > 0
                  ? "All your conversations are in Archived. Restore one or drop a new Note."
                  : "Every Note you drop opens a pending chat here until someone scans it and joins."
              }}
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

        <template v-for="sec in activeChatSections" :key="sec.key">
          <section v-if="sec.rows.length > 0" class="space-y-2">
            <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {{ sec.title }}
            </h2>
            <ul class="divide-y divide-border/80 overflow-hidden rounded-2xl border border-border bg-card">
              <li
                v-for="c in sec.rows"
                :key="c.id"
                :class="[
                  'theme-motion flex items-center gap-2.5 px-3 py-2.5 hover:bg-secondary/35',
                  unreadCountFor(c.id) > 0 ? 'bg-primary/5' : '',
                ]"
              >
                <NuxtLink :to="`/chat/${c.id}`" class="flex min-w-0 flex-1 items-center gap-3">
                  <div class="relative shrink-0">
                    <div
                      v-if="c.doodle_hex && decodeDoodleThumb(c.doodle_hex)"
                      class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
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
                      class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-primary"
                    >
                      <Clock v-if="c.waiting_for_join" class="size-4" aria-hidden="true" />
                      <MessagesSquare v-else class="size-4" aria-hidden="true" />
                    </span>
                    <span
                      v-if="unreadCountFor(c.id) > 0"
                      class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-rose-600 ring-2 ring-background"
                      aria-hidden="true"
                    />
                  </div>

                  <div class="min-w-0 flex-1 space-y-0.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate font-display text-sm font-bold text-foreground">
                        {{ chatTitle(c) }}
                      </span>
                      <div class="flex shrink-0 items-center gap-1.5">
                        <span
                          v-if="unreadCountFor(c.id) > 0"
                          class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
                        >
                          {{ unreadCountFor(c.id) > 99 ? "99+" : unreadCountFor(c.id) }}
                        </span>
                        <span class="text-[10px] text-muted-foreground tabular-nums">
                          {{ timeAgo(Date.parse(c.last_at)) }}
                        </span>
                      </div>
                    </div>

                    <p
                      :class="[
                        'line-clamp-1 text-xs',
                        unreadCountFor(c.id) > 0 ? 'font-medium text-foreground' : 'text-muted-foreground',
                      ]"
                    >
                      <template v-if="c.last_body">
                        <span v-if="c.last_from_me" class="font-medium text-foreground/75">You: </span>
                        {{ c.last_body }}
                      </template>
                      <span v-else class="italic">
                        {{ c.opener ? `“${c.opener}”` : "No messages yet." }}
                      </span>
                    </p>

                    <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                      <span
                        v-if="c.peer_left"
                        class="font-medium text-amber-600 dark:text-amber-400"
                      >
                        Left chat · read-only
                      </span>
                      <span
                        v-else-if="c.waiting_for_join"
                        class="font-medium text-amber-600 dark:text-amber-400"
                      >
                        Pending
                      </span>
                      <span
                        v-else-if="c.their_keep && !c.my_keep"
                        class="font-semibold text-primary"
                      >
                        Keep requested
                      </span>
                      <span
                        v-else-if="c.my_keep"
                        class="font-medium text-primary/80"
                      >
                        Kept ✓
                      </span>
                      <span
                        v-if="c.radius_m"
                        class="inline-flex items-center gap-0.5 text-muted-foreground"
                      >
                        <MapPin class="size-2.5 text-primary" aria-hidden="true" />
                        <span>
                          {{ c.radius_m >= 1000 ? `${c.radius_m / 1000} km` : `${c.radius_m} m` }}
                        </span>
                      </span>
                    </div>
                  </div>
                </NuxtLink>

                <button
                  type="button"
                  class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  aria-label="Chat actions"
                  @click="openMenu(c)"
                >
                  <MoreVertical class="size-4" aria-hidden="true" />
                </button>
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

    <!-- Row ⋯ Action Sheet -->
    <BaseModal
      :open="Boolean(menuChat)"
      label="Chat actions"
      variant="sheet"
      backdrop-class="bg-black/60 backdrop-blur-sm"
      panel-class="space-y-1 p-4"
      @close="menuChat = null"
    >
      <template v-if="menuChat">
        <p class="truncate px-2 pb-2 font-display text-sm font-bold text-foreground">
          {{ chatTitle(menuChat) }}
        </p>
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
          @click="handleToggleArchive(menuChat, !menuChat.archived)"
        >
          <ArchiveRestore v-if="menuChat.archived" class="size-4 text-primary" aria-hidden="true" />
          <Archive v-else class="size-4 text-primary" aria-hidden="true" />
          <span>
            {{
              menuChat.archived
                ? menuChat.kind === "contact"
                  ? "Restore to Contacts"
                  : "Restore to Chats"
                : "Archive chat"
            }}
          </span>
        </button>
        <button
          v-if="menuChat.kind === 'note' && menuChat.role === 'a' && !!menuChat.short_id"
          type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
          @click="openSlip(menuChat)"
        >
          <PenTool v-if="menuChat.doodle_hex" class="size-4 text-primary" aria-hidden="true" />
          <QrCode v-else class="size-4 text-primary" aria-hidden="true" />
          <span>{{ menuChat.doodle_hex ? "Show DropCode" : "Show QR" }}</span>
        </button>
        <button
          v-if="menuChat.kind === 'note' && menuChat.role === 'a' && menuChat.waiting_for_join"
          type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
          @click="openEditNote(menuChat)"
        >
          <Pencil class="size-4 text-primary" aria-hidden="true" />
          <span>Edit Secret Note</span>
        </button>
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-foreground hover:bg-secondary"
          @click="openRenameChat(menuChat)"
        >
          <Pencil class="size-4 text-primary" aria-hidden="true" />
          <span>Rename privately</span>
        </button>
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-destructive hover:bg-destructive/10"
          @click="openRemoveConfirm(menuChat)"
        >
          <Trash2 class="size-4" aria-hidden="true" />
          <span>
            {{
              menuChat.kind === "contact"
                ? "Remove contact"
                : menuChat.waiting_for_join
                  ? "Cancel note"
                  : "Delete chat"
            }}
          </span>
        </button>
      </template>
    </BaseModal>

    <!-- Single delete confirmation -->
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
                  : "This deletes only your copy of the conversation. The other person will see that you left until they delete theirs or inactivity expires."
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

    <!-- Batch delete confirmation -->
    <BaseModal
      :open="confirmBatchDeleteOpen"
      label="Confirm batch delete"
      variant="sheet"
      backdrop-class="bg-black/70 backdrop-blur-sm"
      panel-class="space-y-4 p-5"
      :close-on-backdrop="!batchBusy"
      @close="!batchBusy && (confirmBatchDeleteOpen = false)"
    >
      <div class="space-y-1">
        <h3 class="font-display text-lg font-bold text-foreground">
          Delete {{ selectedArchiveIds.length }} archived
          {{ selectedArchiveIds.length === 1 ? "chat" : "chats" }}?
        </h3>
        <p class="text-xs leading-relaxed text-muted-foreground">
          This removes your copy of each selected conversation (and cancels any unjoined pending
          notes permanently). Peers still in active threads see that you left.
        </p>
      </div>
      <div class="space-y-2">
        <button
          type="button"
          :disabled="batchBusy"
          class="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-sm font-semibold text-destructive disabled:opacity-50"
          @click="handleConfirmBatchDelete"
        >
          <Loader2 v-if="batchBusy" class="size-4 animate-spin" aria-hidden="true" />
          <Trash2 v-else class="size-4" aria-hidden="true" />
          <span>Yes, delete selected</span>
        </button>
        <button
          type="button"
          :disabled="batchBusy"
          class="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
          @click="confirmBatchDeleteOpen = false"
        >
          Cancel
        </button>
      </div>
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
      <div class="flex justify-end gap-2 border-t border-border pt-2">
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
