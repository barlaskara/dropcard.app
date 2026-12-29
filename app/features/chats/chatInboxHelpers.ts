import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  normalizeNoteLabel,
  type ChatRetentionConfig,
} from "@dropnote/contracts";
import { hexToBytes, unpackBitmap } from "@dropnote/vision-core";
import type { ChatSummaryRow } from "~/composables/useNotifications";

export type ChatsActiveTab = "chats" | "contacts";

export function resolveChatRetention(
  cfg?: Partial<ChatRetentionConfig>,
): ChatRetentionConfig {
  return {
    pendingNoteArchiveDays:
      cfg?.pendingNoteArchiveDays ?? DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteArchiveDays,
    pendingNoteDeleteDays:
      cfg?.pendingNoteDeleteDays ?? DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteDeleteDays,
    anonUserInactivityDeleteDays:
      cfg?.anonUserInactivityDeleteDays ??
      DEFAULT_CHAT_RETENTION_CONFIG.anonUserInactivityDeleteDays,
  };
}

export function autoDeleteLabel(
  c: Pick<ChatSummaryRow, "auto_delete_at">,
  nowMs = Date.now(),
): string | null {
  if (!c.auto_delete_at) return null;
  const diffMs = Date.parse(c.auto_delete_at) - nowMs;
  if (!Number.isFinite(diffMs)) return null;
  const daysLeft = Math.ceil(diffMs / 86_400_000);
  if (daysLeft <= 1) return "Deletes today";
  return `Deletes in ${daysLeft}d`;
}

const doodleThumbCache = new Map<string, Uint8Array | null>();
const MAX_DOODLE_THUMB_CACHE = 200;

export function decodeDoodleThumb(hex: string): Uint8Array | null {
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

export function defaultChatTitle(
  c: Pick<
    ChatSummaryRow,
    "id" | "kind" | "peer_name" | "label" | "waiting_for_join" | "short_id" | "bound"
  >,
): string {
  if (c.peer_name) return c.peer_name;
  if (c.kind === "contact") return `Contact · ${c.id.slice(0, 4)}`;
  const cleanLabel = normalizeNoteLabel(c.label);
  if (c.waiting_for_join) {
    return cleanLabel || (c.short_id ? `Note · ${c.short_id.toUpperCase()}` : "Pending Note");
  }
  return c.bound ? cleanLabel || "Matched Note" : `Stranger #${c.id.slice(0, 4)}`;
}

export function chatTitle(
  c: Pick<
    ChatSummaryRow,
    | "id"
    | "kind"
    | "peer_name"
    | "label"
    | "waiting_for_join"
    | "short_id"
    | "bound"
    | "custom_title"
  >,
): string {
  const custom = c.custom_title?.trim();
  return custom || defaultChatTitle(c);
}

export function matchesChatFilters(
  c: ChatSummaryRow,
  options: {
    query: string;
    unreadOnly: boolean;
    unreadCount: number;
    draftText?: string;
  },
): boolean {
  if (options.unreadOnly && options.unreadCount === 0) return false;
  const q = options.query.trim().toLowerCase();
  if (!q) return true;
  const draft = (options.draftText ?? "").toLowerCase();
  return (
    chatTitle(c).toLowerCase().includes(q) ||
    (c.location_label?.toLowerCase().includes(q) ?? false) ||
    (c.last_body?.toLowerCase().includes(q) ?? false) ||
    (c.opener?.toLowerCase().includes(q) ?? false) ||
    (draft.length > 0 && draft.includes(q))
  );
}
