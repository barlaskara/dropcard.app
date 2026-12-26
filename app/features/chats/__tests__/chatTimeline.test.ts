import { describe, expect, it } from "vitest";
import {
  buildMessageTimeline,
  formatChatListTimestamp,
  formatDayDividerLabel,
  formatFullTimestamp,
  getLocalDayKey,
} from "../chatTimeline";

function localIso(year: number, monthIndex: number, day: number, hour: number, minute: number) {
  return new Date(year, monthIndex, day, hour, minute, 0, 0).toISOString();
}

describe("chatTimeline", () => {
  const now = new Date(2026, 11, 26, 15, 0, 0, 0).getTime(); // Dec 26, 2026

  it("produces local YYYY-MM-DD day keys and handles invalid input", () => {
    expect(getLocalDayKey(localIso(2026, 11, 26, 0, 5))).toBe("2026-12-26");
    expect(getLocalDayKey("not-a-date")).toBe("");
    expect(getLocalDayKey(Number.NaN)).toBe("");
  });

  it("formats WhatsApp-style day divider labels across day and year boundaries", () => {
    expect(formatDayDividerLabel(localIso(2026, 11, 26, 9, 0), now)).toBe("Today");
    expect(formatDayDividerLabel(localIso(2026, 11, 25, 23, 55), now)).toBe("Yesterday");

    const earlierSameYear = localIso(2026, 11, 22, 12, 0);
    const sameYearLabel = formatDayDividerLabel(earlierSameYear, now);
    expect(sameYearLabel).toBe(
      new Date(earlierSameYear).toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
    );

    const priorYear = localIso(2025, 11, 22, 12, 0);
    const priorYearLabel = formatDayDividerLabel(priorYear, now);
    expect(priorYearLabel).toBe(
      new Date(priorYear).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    );
    expect(priorYearLabel).toContain("2025");
  });

  it("formats per-chat row timestamps for Today, Yesterday, same year, and prior year", () => {
    const today = localIso(2026, 11, 26, 14, 32);
    expect(formatChatListTimestamp(today, now)).toBe(
      new Date(today).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    );
    expect(formatChatListTimestamp(localIso(2026, 11, 25, 8, 0), now)).toBe("Yesterday");

    const sameYear = localIso(2026, 10, 3, 10, 0);
    expect(formatChatListTimestamp(sameYear, now)).toBe(
      new Date(sameYear).toLocaleDateString([], { month: "short", day: "numeric" }),
    );

    const priorYear = localIso(2025, 10, 3, 10, 0);
    expect(formatChatListTimestamp(priorYear, now)).toBe(
      new Date(priorYear).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    );
  });

  it("formats full timestamps safely", () => {
    const iso = localIso(2026, 11, 26, 14, 32);
    expect(formatFullTimestamp(iso).length).toBeGreaterThan(0);
    expect(formatFullTimestamp("invalid")).toBe("");
  });

  it("builds day dividers and groups consecutive same-sender messages within window", () => {
    const messages = [
      { id: "m1", sender_slot: "a", created_at: localIso(2026, 11, 25, 22, 0), deleted_at: null },
      { id: "m2", sender_slot: "a", created_at: localIso(2026, 11, 25, 22, 1), deleted_at: null },
      { id: "m3", sender_slot: "a", created_at: localIso(2026, 11, 25, 22, 2), deleted_at: null },
      { id: "m4", sender_slot: "a", created_at: localIso(2026, 11, 25, 22, 10), deleted_at: null },
      { id: "m5", sender_slot: "b", created_at: localIso(2026, 11, 25, 22, 11), deleted_at: null },
      { id: "m6", sender_slot: "b", created_at: localIso(2026, 11, 26, 0, 1), deleted_at: null },
    ];

    const timeline = buildMessageTimeline(messages, { now });
    expect(timeline.map((t) => t.showDayDivider)).toEqual([true, false, false, false, false, true]);
    expect(timeline[0]?.dayLabel).toBe("Yesterday");
    expect(timeline[5]?.dayLabel).toBe("Today");

    // m1, m2, m3 form one group; m4 is after 8m gap; m5 different sender; m6 new day
    expect(timeline.map((t) => [t.isFirstInGroup, t.isLastInGroup])).toEqual([
      [true, false],
      [false, false],
      [false, true],
      [true, true],
      [true, true],
      [true, true],
    ]);
  });

  it("does not group deleted messages or secret note messages", () => {
    const messages = [
      { id: "secret", sender_slot: "a", created_at: localIso(2026, 11, 26, 10, 0), deleted_at: null },
      { id: "m2", sender_slot: "a", created_at: localIso(2026, 11, 26, 10, 1), deleted_at: null },
      {
        id: "m3",
        sender_slot: "a",
        created_at: localIso(2026, 11, 26, 10, 2),
        deleted_at: localIso(2026, 11, 26, 10, 3),
      },
      { id: "m4", sender_slot: "a", created_at: localIso(2026, 11, 26, 10, 3), deleted_at: null },
    ];

    const timeline = buildMessageTimeline(messages, { now, secretNoteId: "secret" });
    expect(timeline.map((t) => [t.isFirstInGroup, t.isLastInGroup])).toEqual([
      [true, true],
      [true, true],
      [true, true],
      [true, true],
    ]);
  });
});
