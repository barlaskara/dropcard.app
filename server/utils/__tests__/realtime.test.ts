import { afterEach, describe, expect, it, vi } from "vitest";
import {
  broadcastChatMessage,
  broadcastChatState,
  broadcastInboxNotification,
} from "../realtime";

describe("server/utils/realtime", () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalBroadcastFlag = process.env.ENABLE_SUPABASE_REALTIME_BROADCAST;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;

    if (originalServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;

    if (originalBroadcastFlag === undefined) {
      delete process.env.ENABLE_SUPABASE_REALTIME_BROADCAST;
    } else {
      process.env.ENABLE_SUPABASE_REALTIME_BROADCAST = originalBroadcastFlag;
    }

    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("skips outbound HTTP broadcasts by default when ENABLE_SUPABASE_REALTIME_BROADCAST is unset", async () => {
    delete process.env.ENABLE_SUPABASE_REALTIME_BROADCAST;
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret-key";

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await broadcastChatMessage("chat-123", {
      id: "m1",
      sender_slot: "a",
      body: "hi",
      created_at: "2026-11-28T00:00:00.000Z",
    });
    await broadcastChatState("chat-123", "keep_updated", { chatId: "chat-123" });
    await broadcastInboxNotification({
      deviceIds: ["dev-1"],
      userIds: ["user-1"],
      event: {
        id: "ev-default",
        type: "chat_message",
        title: "New message",
        body: "Hello",
        url: "/chat/chat-1",
        createdAt: "2026-11-28T00:00:00.000Z",
      },
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("batches device (public) and user (private) inbox notifications in one HTTP broadcast", async () => {
    process.env.ENABLE_SUPABASE_REALTIME_BROADCAST = "true";
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret-key";

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await broadcastInboxNotification({
      deviceIds: ["dev-1", "dev-1", "bad,device", null],
      userIds: ["user-1", "user-1", undefined],
      event: {
        id: "ev-1",
        type: "chat_message",
        title: "New message",
        body: "Hello",
        url: "/chat/chat-1",
        createdAt: "2026-11-28T00:00:00.000Z",
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example.supabase.co/realtime/v1/api/broadcast");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      apikey: "service-role-secret-key",
      Authorization: "Bearer service-role-secret-key",
      "Content-Type": "application/json",
    });

    const body = JSON.parse(String(init.body)) as {
      messages: Array<{ topic: string; event: string; private: boolean }>;
    };
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]).toMatchObject({
      topic: "inbox:device:dev-1",
      event: "notification",
      private: false,
    });
    expect(body.messages[1]).toMatchObject({
      topic: "inbox:user:user-1",
      event: "notification",
      private: true,
    });
  });

  it("broadcasts public chat messages and state updates and drops unsafe IDs", async () => {
    process.env.ENABLE_SUPABASE_REALTIME_BROADCAST = "true";
    process.env.SUPABASE_URL = "https://example.supabase.co/";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret-key";

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await broadcastChatMessage("bad,chat", {
      id: "m1",
      sender_slot: "a",
      body: "hi",
      created_at: "2026-11-28T00:00:00.000Z",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await broadcastChatMessage("chat-123", {
      id: "m1",
      sender_slot: "a",
      body: "hi",
      created_at: "2026-11-28T00:00:00.000Z",
    });
    await broadcastChatState("chat-123", "keep_updated", {
      chatId: "chat-123",
      kind: "contact",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));
    expect(firstBody.messages[0]).toMatchObject({
      topic: "chat-live:chat-123",
      event: "message",
      private: false,
    });
    const secondBody = JSON.parse(String((fetchMock.mock.calls[1]![1] as RequestInit).body));
    expect(secondBody.messages[0]).toMatchObject({
      topic: "chat-live:chat-123",
      event: "keep_updated",
      private: false,
    });
  });

  it("no-ops cleanly when Supabase env config is missing or placeholder", async () => {
    process.env.ENABLE_SUPABASE_REALTIME_BROADCAST = "true";
    process.env.SUPABASE_URL = "https://placeholder.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "placeholder-key";

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await broadcastInboxNotification({
      deviceIds: ["dev-1"],
      userIds: ["user-1"],
      event: {
        id: "ev-2",
        type: "account_deleted",
        title: "Account deleted",
        body: "Removed",
        url: "/",
        createdAt: "2026-11-28T00:00:00.000Z",
      },
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
