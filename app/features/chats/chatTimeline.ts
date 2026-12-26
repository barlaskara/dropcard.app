import { clockTime } from "../../../shared/matchbox/time";

function toTimestampMs(ts: number | string): number | null {
  if (typeof ts === "number") {
    return Number.isFinite(ts) ? ts : null;
  }
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Local calendar day key (`YYYY-MM-DD`) used for WhatsApp-style day dividers.
 */
export function getLocalDayKey(ts: number | string): string {
  const ms = toTimestampMs(ts);
  if (ms === null) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isYesterdayLocal(date: Date, nowDate: Date): boolean {
  const yesterday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
  return (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  );
}

/**
 * WhatsApp-style chronological divider label:
 * - Same local calendar day -> "Today"
 * - Previous local calendar day -> "Yesterday"
 * - Same year -> e.g. "Mon, Dec 22"
 * - Prior year -> e.g. "Dec 22, 2025"
 */
export function formatDayDividerLabel(ts: number | string, now = Date.now()): string {
  const ms = toTimestampMs(ts);
  if (ms === null) return "";
  const date = new Date(ms);
  const nowDate = new Date(now);
  if (getLocalDayKey(ms) === getLocalDayKey(now)) return "Today";
  if (isYesterdayLocal(date, nowDate)) return "Yesterday";
  if (date.getFullYear() === nowDate.getFullYear()) {
    return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

/**
 * WhatsApp-style per-chat row timestamp for `/chats`:
 * - Today -> exact clock time (e.g. "14:32")
 * - Yesterday -> "Yesterday"
 * - Same year -> e.g. "Dec 22"
 * - Prior year -> e.g. "Dec 22, 2025"
 */
export function formatChatListTimestamp(ts: number | string, now = Date.now()): string {
  const ms = toTimestampMs(ts);
  if (ms === null) return "";
  const date = new Date(ms);
  const nowDate = new Date(now);
  if (getLocalDayKey(ms) === getLocalDayKey(now)) return clockTime(ms);
  if (isYesterdayLocal(date, nowDate)) return "Yesterday";
  if (date.getFullYear() === nowDate.getFullYear()) {
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Full localized date + time string for hover tooltips and accessible descriptions.
 */
export function formatFullTimestamp(ts: number | string): string {
  const ms = toTimestampMs(ts);
  if (ms === null) return "";
  try {
    return new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export interface TimelineMessageLike {
  id: string;
  sender_slot: string;
  created_at: string;
  deleted_at?: string | null;
}

export interface MessageTimelineItem<T extends TimelineMessageLike = TimelineMessageLike> {
  message: T;
  index: number;
  dayKey: string;
  dayLabel: string;
  showDayDivider: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  fullTimestamp: string;
}

export const DEFAULT_MESSAGE_GROUP_WINDOW_MS = 3 * 60_000;

function canGroupMessages<T extends TimelineMessageLike>(
  prev: T | undefined,
  curr: T,
  prevDayKey: string,
  currDayKey: string,
  groupWindowMs: number,
  secretNoteId: string | null | undefined,
): boolean {
  if (!prev) return false;
  if (prevDayKey !== currDayKey || !currDayKey) return false;
  if (prev.sender_slot !== curr.sender_slot) return false;
  if (prev.deleted_at || curr.deleted_at) return false;
  if (secretNoteId && (prev.id === secretNoteId || curr.id === secretNoteId)) return false;
  const prevMs = toTimestampMs(prev.created_at);
  const currMs = toTimestampMs(curr.created_at);
  if (prevMs === null || currMs === null) return false;
  const delta = currMs - prevMs;
  return delta >= 0 && delta <= groupWindowMs;
}

/**
 * Annotates a chronologically ordered message array with WhatsApp-style day
 * dividers, consecutive sender grouping flags, and tooltip timestamps.
 */
export function buildMessageTimeline<T extends TimelineMessageLike>(
  messages: readonly T[],
  options?: {
    now?: number;
    groupWindowMs?: number;
    secretNoteId?: string | null;
  },
): MessageTimelineItem<T>[] {
  const now = options?.now ?? Date.now();
  const groupWindowMs = options?.groupWindowMs ?? DEFAULT_MESSAGE_GROUP_WINDOW_MS;
  const secretNoteId = options?.secretNoteId ?? null;

  const dayKeys = messages.map((m) => getLocalDayKey(m.created_at));

  return messages.map((message, index) => {
    const prev = index > 0 ? messages[index - 1] : undefined;
    const next = index < messages.length - 1 ? messages[index + 1] : undefined;
    const dayKey = dayKeys[index] ?? "";
    const prevDayKey = index > 0 ? (dayKeys[index - 1] ?? "") : "";
    const nextDayKey = index < messages.length - 1 ? (dayKeys[index + 1] ?? "") : "";

    const showDayDivider = Boolean(dayKey) && (index === 0 || dayKey !== prevDayKey);
    const groupedWithPrev = canGroupMessages(
      prev,
      message,
      prevDayKey,
      dayKey,
      groupWindowMs,
      secretNoteId,
    );
    const groupedWithNext = next
      ? canGroupMessages(message, next, dayKey, nextDayKey, groupWindowMs, secretNoteId)
      : false;

    return {
      message,
      index,
      dayKey,
      dayLabel: formatDayDividerLabel(message.created_at, now),
      showDayDivider,
      isFirstInGroup: !groupedWithPrev,
      isLastInGroup: !groupedWithNext,
      fullTimestamp: formatFullTimestamp(message.created_at),
    };
  });
}
