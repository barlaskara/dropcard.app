import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  DEFAULT_CHAT_RETENTION_CONFIG,
  resolveChatRetentionConfig,
  toChatRetentionMs,
} from "../chats/retentionConfig";

describe("chat retentionConfig", () => {
  it("returns WhatsApp-style default timers when env vars are unset", () => {
    expect(resolveChatRetentionConfig({})).toEqual({
      pendingNoteArchiveDays: 7,
      pendingNoteDeleteDays: 30,
      anonUserInactivityDeleteDays: 30,
    });
    expect(toChatRetentionMs(DEFAULT_CHAT_RETENTION_CONFIG)).toEqual({
      pendingNoteArchiveMs: 7 * DAY_MS,
      pendingNoteDeleteMs: 30 * DAY_MS,
      anonUserInactivityDeleteMs: 30 * DAY_MS,
    });
  });

  it("parses valid positive integer env overrides", () => {
    expect(
      resolveChatRetentionConfig({
        CHAT_PENDING_NOTE_ARCHIVE_DAYS: "5",
        CHAT_PENDING_NOTE_DELETE_DAYS: "21",
        CHAT_ANON_INACTIVITY_DELETE_DAYS: "45",
      }),
    ).toEqual({
      pendingNoteArchiveDays: 5,
      pendingNoteDeleteDays: 21,
      anonUserInactivityDeleteDays: 45,
    });
  });

  it("falls back safely on invalid, zero, negative, or non-integer values", () => {
    expect(
      resolveChatRetentionConfig({
        CHAT_PENDING_NOTE_ARCHIVE_DAYS: "0",
        CHAT_PENDING_NOTE_DELETE_DAYS: "-10",
        CHAT_ANON_INACTIVITY_DELETE_DAYS: "abc",
      }),
    ).toEqual(DEFAULT_CHAT_RETENTION_CONFIG);

    expect(
      resolveChatRetentionConfig({
        CHAT_PENDING_NOTE_ARCHIVE_DAYS: "3.5",
        CHAT_PENDING_NOTE_DELETE_DAYS: "",
        CHAT_ANON_INACTIVITY_DELETE_DAYS: " 15 ",
      }),
    ).toEqual({
      pendingNoteArchiveDays: 7,
      pendingNoteDeleteDays: 30,
      anonUserInactivityDeleteDays: 15,
    });
  });

  it("clamps pendingNoteDeleteDays to be >= pendingNoteArchiveDays", () => {
    expect(
      resolveChatRetentionConfig({
        CHAT_PENDING_NOTE_ARCHIVE_DAYS: "40",
        CHAT_PENDING_NOTE_DELETE_DAYS: "14",
      }),
    ).toEqual({
      pendingNoteArchiveDays: 40,
      pendingNoteDeleteDays: 40,
      anonUserInactivityDeleteDays: 30,
    });
  });
});
