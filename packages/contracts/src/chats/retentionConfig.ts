export const DAY_MS = 24 * 60 * 60 * 1000;

export interface ChatRetentionConfig {
  /** Days of inactivity before a pending (unjoined) DropCode/QR note auto-archives. */
  pendingNoteArchiveDays: number;
  /** Total days of inactivity before a pending (unjoined) DropCode/QR note and its QR are deleted. */
  pendingNoteDeleteDays: number;
  /** Days of inactivity before an anonymous user's device, chats/contacts slot, and messages are purged. */
  anonUserInactivityDeleteDays: number;
}

export interface ChatRetentionMs {
  pendingNoteArchiveMs: number;
  pendingNoteDeleteMs: number;
  anonUserInactivityDeleteMs: number;
}

export const DEFAULT_CHAT_RETENTION_CONFIG: ChatRetentionConfig = {
  pendingNoteArchiveDays: 7,
  pendingNoteDeleteDays: 30,
  anonUserInactivityDeleteDays: 30,
};

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return parsed;
}

/**
 * Single source of truth for chat & DropCode retention timers.
 * Reads positive integer day values from env with safe defaults and ensures
 * `pendingNoteDeleteDays >= pendingNoteArchiveDays`.
 */
export function resolveChatRetentionConfig(
  env: Record<string, string | undefined> = {},
): ChatRetentionConfig {
  const pendingNoteArchiveDays = parsePositiveInt(
    env.CHAT_PENDING_NOTE_ARCHIVE_DAYS,
    DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteArchiveDays,
  );
  const rawPendingDeleteDays = parsePositiveInt(
    env.CHAT_PENDING_NOTE_DELETE_DAYS,
    DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteDeleteDays,
  );
  const pendingNoteDeleteDays = Math.max(pendingNoteArchiveDays, rawPendingDeleteDays);
  const anonUserInactivityDeleteDays = parsePositiveInt(
    env.CHAT_ANON_INACTIVITY_DELETE_DAYS,
    DEFAULT_CHAT_RETENTION_CONFIG.anonUserInactivityDeleteDays,
  );

  return {
    pendingNoteArchiveDays,
    pendingNoteDeleteDays,
    anonUserInactivityDeleteDays,
  };
}

export function toChatRetentionMs(
  config: ChatRetentionConfig = DEFAULT_CHAT_RETENTION_CONFIG,
): ChatRetentionMs {
  return {
    pendingNoteArchiveMs: config.pendingNoteArchiveDays * DAY_MS,
    pendingNoteDeleteMs: config.pendingNoteDeleteDays * DAY_MS,
    anonUserInactivityDeleteMs: config.anonUserInactivityDeleteDays * DAY_MS,
  };
}
