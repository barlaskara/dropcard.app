import { afterEach, describe, expect, it, vi } from "vitest";
import {
  broadcastChatMessage,
  broadcastChatState,
  broadcastInboxNotification,
} from "../realtime";

describe("server/utils/realtime", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("resolves cleanly without outbound HTTP requests for valid identifiers", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      broadcastChatMessage("chat-123", {
        id: "m1",
        sender_slot: "a",
        body: "hi",
        created_at: "2026-11-28T00:00:00.000Z",
      }),
    ).resolves.toBeUndefined();

    await expect(
      broadcastChatState("chat-123", "keep_updated", {
        chatId: "chat-123",
        kind: "contact",
      }),
    ).resolves.toBeUndefined();

    await expect(
      broadcastInboxNotification({
        deviceIds: ["dev-1", "dev-1", null],
        userIds: ["user-1", undefined],
        event: {
          id: "ev-1",
          type: "chat_message",
          title: "New message",
          body: "Hello",
          url: "/chat/chat-1",
          createdAt: "2026-11-28T00:00:00.000Z",
        },
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves cleanly without outbound HTTP requests for invalid or empty identifiers", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      broadcastChatMessage("bad,chat", {
        id: "m1",
        sender_slot: "a",
        body: "hi",
        created_at: "2026-11-28T00:00:00.000Z",
      }),
    ).resolves.toBeUndefined();

    await expect(
      broadcastChatState("bad chat", "chat_left", { chatId: "bad chat" }),
    ).resolves.toBeUndefined();

    await expect(
      broadcastInboxNotification({
        deviceIds: ["bad,device", null],
        userIds: [undefined, ""],
        event: {
          id: "ev-2",
          type: "account_deleted",
          title: "Account deleted",
          body: "Removed",
          url: "/",
          createdAt: "2026-11-28T00:00:00.000Z",
        },
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
