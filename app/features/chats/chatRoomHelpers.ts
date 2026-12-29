import { normalizeNoteLabel, type ChatGetOutput } from "@dropnote/contracts";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import type { CachedChatMessage, CachedChatMeta } from "~/utils/chat-cache";

export const CHAT_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OutboxMessage {
  clientId: string;
  body: string;
  created_at: string;
  status: "sending" | "failed";
  error?: string;
}

const SYNC_DISMISSED_KEY = "matchbox.sync_dismissed_chats.v1";

export function extractApiErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { data?: Record<string, unknown> };
  const nested = e.data?.data as Record<string, unknown> | undefined;
  if (typeof nested?.code === "string") return nested.code;
  if (typeof e.data?.code === "string") return e.data.code;
  return null;
}

function readDismissedSyncChats(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SYNC_DISMISSED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isSyncDismissedForChat(id: string): boolean {
  if (!id) return false;
  return readDismissedSyncChats().includes(id);
}

export function markSyncDismissedForChat(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    const existing = readDismissedSyncChats();
    if (existing.includes(id)) return;
    const next = [...existing.slice(-99), id];
    window.localStorage.setItem(SYNC_DISMISSED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function computeLatestCursorIso(messages: CachedChatMessage[]): string | null {
  let latest: string | null = null;
  for (const m of messages) {
    if (m.id.startsWith("opener-")) continue;
    const iso = m.updated_at || m.deleted_at || m.edited_at || m.created_at;
    if (iso && (!latest || iso > latest)) {
      latest = iso;
    }
  }
  return latest;
}

export function buildChatStateFromCache(
  id: string,
  cached: {
    meta: CachedChatMeta | null;
    messages: CachedChatMessage[];
    hasMore: boolean;
  },
  snapshotRow?: ChatSummaryRow | null,
): ChatGetOutput | null {
  if (cached.meta) {
    return {
      chat: {
        id: cached.meta.id,
        bound: cached.meta.bound,
        waiting_for_join: cached.meta.waiting_for_join,
        opener_message: cached.meta.opener_message,
        short_id: cached.meta.short_id,
        label: cached.meta.label,
        doodle_hex: cached.meta.doodle_hex,
        radius_m: cached.meta.radius_m,
        location_label: cached.meta.location_label,
        kind: cached.meta.kind,
        my_keep: cached.meta.my_keep,
        their_keep: cached.meta.their_keep,
        last_activity_at: cached.meta.last_activity_at,
        peer_name: cached.meta.peer_name,
        peer_avatar: cached.meta.peer_avatar ?? null,
        frozen: cached.meta.frozen ?? false,
        peer_left: cached.meta.peer_left ?? false,
        peer_deleted: cached.meta.peer_deleted ?? false,
        custom_title: cached.meta.custom_title ?? null,
        archived: cached.meta.archived ?? false,
        auto_archived: cached.meta.auto_archived ?? false,
        archived_at: cached.meta.archived_at ?? null,
        auto_delete_at: cached.meta.auto_delete_at ?? null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: cached.meta.role,
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
  }

  if (snapshotRow) {
    return {
      chat: {
        id: snapshotRow.id,
        bound: snapshotRow.bound,
        waiting_for_join: snapshotRow.waiting_for_join,
        opener_message: snapshotRow.opener,
        short_id: snapshotRow.short_id,
        label: snapshotRow.label,
        doodle_hex: snapshotRow.doodle_hex,
        radius_m: snapshotRow.radius_m,
        location_label: snapshotRow.location_label,
        kind: snapshotRow.kind,
        my_keep: snapshotRow.my_keep,
        their_keep: snapshotRow.their_keep,
        last_activity_at: snapshotRow.last_activity_at,
        peer_name: snapshotRow.peer_name,
        peer_avatar: snapshotRow.peer_avatar ?? null,
        frozen: snapshotRow.frozen ?? false,
        peer_left: snapshotRow.peer_left ?? false,
        peer_deleted: snapshotRow.peer_deleted ?? false,
        custom_title: snapshotRow.custom_title ?? null,
        archived: snapshotRow.archived ?? false,
        auto_archived: snapshotRow.auto_archived ?? false,
        archived_at: snapshotRow.archived_at ?? null,
        auto_delete_at: snapshotRow.auto_delete_at ?? null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: snapshotRow.role,
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
  }

  if (cached.messages.length > 0) {
    return {
      chat: {
        id,
        bound: false,
        waiting_for_join: false,
        opener_message: null,
        short_id: null,
        label: null,
        doodle_hex: null,
        radius_m: null,
        location_label: null,
        kind: "note",
        my_keep: false,
        their_keep: false,
        last_activity_at: cached.messages[cached.messages.length - 1]!.created_at,
        frozen: false,
        peer_left: false,
        custom_title: null,
        archived: false,
        auto_archived: false,
        archived_at: null,
        auto_delete_at: null,
        anon_replies_used: 0,
        anon_replies_limit: null,
      },
      role: "a",
      messages: cached.messages,
      hasMore: cached.hasMore,
      paywall: false,
    };
  }

  return null;
}

export function computeDefaultPeerLabel(
  chat: ChatGetOutput["chat"] | null | undefined,
  chatId: string,
): string {
  if (!chat) return "Chat";
  if (chat.peer_name) return chat.peer_name;
  if (chat.kind === "contact") return `Contact · ${chatId.slice(0, 4)}`;
  const cleanLabel = normalizeNoteLabel(chat.label);
  if (chat.waiting_for_join) {
    return cleanLabel || (chat.short_id ? `Note · ${chat.short_id.toUpperCase()}` : "Pending Note");
  }
  return chat.bound ? cleanLabel || "Matched Note" : `Anonymous #${chatId.slice(0, 4)}`;
}

export function computeHeaderSubtitle(
  chat: ChatGetOutput["chat"] | null | undefined,
  opts: { waitingForJoin: boolean; realtimeActive: boolean },
): string {
  if (!chat) return "";
  if (chat.kind === "contact") {
    if (chat.peer_deleted) return "User deleted · read-only";
    if (chat.peer_left) return "Peer left · read-only";
    if (chat.archived) return "Kept contact · Archived";
    return opts.realtimeActive ? "Kept contact · Live" : "Kept contact";
  }
  if (chat.peer_deleted) return "User deleted · read-only";
  if (chat.peer_left) return "Peer left · read-only";
  if (chat.archived) {
    return chat.auto_archived ? "Archived · inactive" : "Archived";
  }
  if (opts.waitingForJoin) return "Pending · waiting to join";
  if (chat.my_keep) return opts.realtimeActive ? "Keep requested · Live" : "Keep requested";
  if (chat.their_keep) return "They want to Keep";
  return opts.realtimeActive ? "Live" : "Active chat";
}

export function computeStatusDotClass(
  chat: ChatGetOutput["chat"] | null | undefined,
  opts: { isOnline: boolean; waitingForJoin: boolean; realtimeActive: boolean },
): string {
  if (!chat) return "bg-muted-foreground/50";
  if (
    !opts.isOnline ||
    chat.frozen ||
    chat.peer_left ||
    chat.peer_deleted ||
    chat.archived ||
    opts.waitingForJoin
  ) {
    return "bg-amber-500";
  }
  return opts.realtimeActive ? "bg-emerald-500" : "bg-muted-foreground/60";
}

export function isFinePointerDesktop(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return (
    window.matchMedia("(pointer: fine)").matches &&
    !window.matchMedia("(pointer: coarse)").matches
  );
}
