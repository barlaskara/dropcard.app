import { describe, expect, it } from "vitest";
import type { ChatGetOutput } from "@dropnote/contracts";
import type { CachedChatMessage, CachedChatMeta } from "~/utils/chat-cache";
import {
  buildChatStateFromCache,
  computeDefaultPeerLabel,
  computeHeaderSubtitle,
  computeLatestCursorIso,
  computeStatusDotClass,
  extractApiErrorCode,
} from "../chatRoomHelpers";

function makeMsg(overrides: Partial<CachedChatMessage> = {}): CachedChatMessage {
  return {
    id: "m1",
    sender_slot: "a",
    body: "Hello",
    created_at: "2026-12-29T10:00:00.000Z",
    ...overrides,
  };
}

function makeChatMeta(overrides: Partial<CachedChatMeta> = {}): CachedChatMeta {
  return {
    id: "abcd1234-0000-0000-0000-000000000000",
    role: "a",
    bound: false,
    waiting_for_join: false,
    opener_message: null,
    short_id: "xy12",
    label: null,
    doodle_hex: null,
    radius_m: null,
    location_label: null,
    kind: "note",
    my_keep: false,
    their_keep: false,
    last_activity_at: "2026-12-29T10:00:00.000Z",
    peer_name: null,
    peer_avatar: null,
    frozen: false,
    peer_left: false,
    peer_deleted: false,
    custom_title: null,
    archived: false,
    auto_archived: false,
    archived_at: null,
    auto_delete_at: null,
    ...overrides,
  };
}

describe("chatRoomHelpers", () => {
  it("extracts nested and top-level API error codes", () => {
    expect(extractApiErrorCode({ data: { code: "STEP_UP_VERIFICATION_REQUIRED" } })).toBe(
      "STEP_UP_VERIFICATION_REQUIRED",
    );
    expect(extractApiErrorCode({ data: { data: { code: "LINK_NOT_ALLOWED" } } })).toBe(
      "LINK_NOT_ALLOWED",
    );
    expect(extractApiErrorCode(new Error("plain"))).toBeNull();
    expect(extractApiErrorCode(null)).toBeNull();
  });

  it("computes the latest cursor ISO ignoring opener messages", () => {
    expect(computeLatestCursorIso([])).toBeNull();
    expect(
      computeLatestCursorIso([
        makeMsg({ id: "opener-1", created_at: "2026-12-29T12:00:00.000Z" }),
      ]),
    ).toBeNull();
    expect(
      computeLatestCursorIso([
        makeMsg({ id: "m1", created_at: "2026-12-29T09:00:00.000Z" }),
        makeMsg({
          id: "m2",
          created_at: "2026-12-29T09:30:00.000Z",
          edited_at: "2026-12-29T10:15:00.000Z",
        }),
        makeMsg({
          id: "m3",
          created_at: "2026-12-29T09:45:00.000Z",
          updated_at: "2026-12-29T11:00:00.000Z",
        }),
      ]),
    ).toBe("2026-12-29T11:00:00.000Z");
  });

  it("builds ChatGetOutput from meta, snapshot fallback, or messages fallback", () => {
    const id = "abcd1234-0000-0000-0000-000000000000";
    expect(buildChatStateFromCache(id, { meta: null, messages: [], hasMore: false })).toBeNull();

    const fromMeta = buildChatStateFromCache(id, {
      meta: makeChatMeta({ peer_name: "Sam", role: "b" }),
      messages: [makeMsg()],
      hasMore: true,
    });
    expect(fromMeta?.chat.peer_name).toBe("Sam");
    expect(fromMeta?.role).toBe("b");
    expect(fromMeta?.hasMore).toBe(true);

    const fromMessages = buildChatStateFromCache(id, {
      meta: null,
      messages: [makeMsg({ created_at: "2026-12-29T08:00:00.000Z" })],
      hasMore: false,
    });
    expect(fromMessages?.chat.id).toBe(id);
    expect(fromMessages?.role).toBe("a");
    expect(fromMessages?.chat.last_activity_at).toBe("2026-12-29T08:00:00.000Z");
  });

  it("computes peer labels, subtitles, and status dot colors", () => {
    const baseChat: ChatGetOutput["chat"] = {
      ...makeChatMeta(),
      frozen: false,
      peer_left: false,
      custom_title: null,
      archived: false,
      auto_archived: false,
      archived_at: null,
      auto_delete_at: null,
      anon_replies_used: 0,
      anon_replies_limit: null,
    };
    expect(computeDefaultPeerLabel(null, "abcd1234")).toBe("Chat");
    expect(computeDefaultPeerLabel({ ...baseChat, peer_name: "Noah" }, "abcd1234")).toBe("Noah");
    expect(computeDefaultPeerLabel({ ...baseChat, kind: "contact" }, "abcd1234")).toBe(
      "Contact · abcd",
    );
    expect(
      computeDefaultPeerLabel({ ...baseChat, waiting_for_join: true, short_id: "ab12" }, "abcd1234"),
    ).toBe("Note · AB12");
    expect(computeDefaultPeerLabel({ ...baseChat, bound: false }, "abcd1234")).toBe(
      "Anonymous #abcd",
    );

    expect(
      computeHeaderSubtitle(
        { ...baseChat, kind: "contact" },
        { waitingForJoin: false, realtimeActive: true },
      ),
    ).toBe("Kept contact · Live");
    expect(
      computeHeaderSubtitle(
        { ...baseChat, archived: true, auto_archived: true },
        { waitingForJoin: false, realtimeActive: false },
      ),
    ).toBe("Archived · inactive");
    expect(
      computeHeaderSubtitle(
        { ...baseChat, their_keep: true },
        { waitingForJoin: false, realtimeActive: false },
      ),
    ).toBe("They want to Keep");

    expect(
      computeStatusDotClass(baseChat, {
        isOnline: true,
        waitingForJoin: false,
        realtimeActive: true,
      }),
    ).toBe("bg-emerald-500");
    expect(
      computeStatusDotClass(baseChat, {
        isOnline: false,
        waitingForJoin: false,
        realtimeActive: true,
      }),
    ).toBe("bg-amber-500");
    expect(
      computeStatusDotClass(
        { ...baseChat, frozen: true },
        { isOnline: true, waitingForJoin: false, realtimeActive: true },
      ),
    ).toBe("bg-amber-500");
  });
});
