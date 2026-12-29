import { describe, expect, it } from "vitest";
import { DEFAULT_CHAT_RETENTION_CONFIG } from "@dropnote/contracts";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import {
  autoDeleteLabel,
  chatTitle,
  defaultChatTitle,
  matchesChatFilters,
  resolveChatRetention,
} from "../chatInboxHelpers";

function makeChat(overrides: Partial<ChatSummaryRow> = {}): ChatSummaryRow {
  return {
    id: "abcd1234-0000-0000-0000-000000000000",
    kind: "note",
    role: "a",
    bound: false,
    waiting_for_join: false,
    short_id: "xy99",
    label: null,
    opener: null,
    doodle_hex: null,
    location_label: null,
    last_body: null,
    last_activity_at: "2026-12-29T08:00:00.000Z",
    my_keep: false,
    peer_keep: false,
    peer_name: null,
    custom_title: null,
    archived: false,
    auto_archived: false,
    archived_at: null,
    auto_delete_at: null,
    peer_left: false,
    peer_deleted: false,
    ...overrides,
  } as ChatSummaryRow;
}

describe("chatInboxHelpers", () => {
  it("resolves retention config with defaults", () => {
    expect(resolveChatRetention()).toEqual(DEFAULT_CHAT_RETENTION_CONFIG);
    expect(resolveChatRetention({ pendingNoteArchiveDays: 14 })).toEqual({
      ...DEFAULT_CHAT_RETENTION_CONFIG,
      pendingNoteArchiveDays: 14,
    });
  });

  it("formats auto-delete countdown labels", () => {
    const now = Date.parse("2026-12-29T12:00:00.000Z");
    expect(autoDeleteLabel({ auto_delete_at: null }, now)).toBeNull();
    expect(autoDeleteLabel({ auto_delete_at: "not-a-date" }, now)).toBeNull();
    expect(autoDeleteLabel({ auto_delete_at: "2026-12-29T20:00:00.000Z" }, now)).toBe(
      "Deletes today",
    );
    expect(autoDeleteLabel({ auto_delete_at: "2026-12-28T20:00:00.000Z" }, now)).toBe(
      "Deletes today",
    );
    expect(autoDeleteLabel({ auto_delete_at: "2027-01-03T12:00:00.000Z" }, now)).toBe(
      "Deletes in 5d",
    );
  });

  it("computes default and custom chat titles", () => {
    expect(defaultChatTitle(makeChat({ peer_name: "Maya" }))).toBe("Maya");
    expect(defaultChatTitle(makeChat({ kind: "contact" }))).toBe("Contact · abcd");
    expect(
      defaultChatTitle(makeChat({ waiting_for_join: true, short_id: "ab12" })),
    ).toBe("Note · AB12");
    expect(
      defaultChatTitle(makeChat({ waiting_for_join: true, short_id: null })),
    ).toBe("Pending Note");
    expect(defaultChatTitle(makeChat({ bound: true, label: "Coffee Table" }))).toBe(
      "Coffee Table",
    );
    expect(defaultChatTitle(makeChat({ bound: true, label: null }))).toBe("Matched Note");
    expect(defaultChatTitle(makeChat({ bound: false }))).toBe("Stranger #abcd");

    expect(chatTitle(makeChat({ custom_title: "  My Alias  ", peer_name: "Maya" }))).toBe(
      "My Alias",
    );
    expect(chatTitle(makeChat({ custom_title: "   ", peer_name: "Maya" }))).toBe("Maya");
  });

  it("filters chats by unread, title, location, last message, opener, and draft", () => {
    const chat = makeChat({
      peer_name: "Lukas",
      location_label: "Zurich HB",
      last_body: "See you at 5",
      opener: "Left a note by the fountain",
    });

    expect(
      matchesChatFilters(chat, { query: "", unreadOnly: false, unreadCount: 0 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "", unreadOnly: true, unreadCount: 0 }),
    ).toBe(false);
    expect(
      matchesChatFilters(chat, { query: "", unreadOnly: true, unreadCount: 2 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "luk", unreadOnly: false, unreadCount: 0 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "zurich", unreadOnly: false, unreadCount: 0 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "at 5", unreadOnly: false, unreadCount: 0 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "fountain", unreadOnly: false, unreadCount: 0 }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, {
        query: "bring umbrella",
        unreadOnly: false,
        unreadCount: 0,
        draftText: "Don't forget to bring umbrella",
      }),
    ).toBe(true);
    expect(
      matchesChatFilters(chat, { query: "unmatched", unreadOnly: false, unreadCount: 0 }),
    ).toBe(false);
  });
});
