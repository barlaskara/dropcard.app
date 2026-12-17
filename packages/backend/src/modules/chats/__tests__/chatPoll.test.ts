import { describe, expect, it } from "vitest";
import type { ActorIdentity } from "../../../kernel/context";
import { ExpiredError, ForbiddenError } from "../../../kernel/errors";
import {
  InMemoryPushChannelAdapter,
  InMemoryRealtimeAdapter,
  NotificationService,
} from "../../notifications";
import { ChatService, InMemoryChatRepository } from "../index";

function makeActor(overrides: Partial<ActorIdentity> = {}): ActorIdentity {
  return {
    deviceId: null,
    userId: null,
    anonToken: null,
    requiresRotation: false,
    deviceMismatch: false,
    ...overrides,
  };
}

describe("ChatService.poll", () => {
  it("returns only messages strictly after the since cursor and reflects keep/join state", async () => {
    const nowMs = Date.parse("2026-11-30T10:00:00.000Z");
    const repo = new InMemoryChatRepository();
    const notifications = new NotificationService({
      realtime: new InMemoryRealtimeAdapter(),
      pushChannels: [new InMemoryPushChannelAdapter("webpush")],
      now: () => nowMs,
    });
    const service = new ChatService({ repo, notifications, now: () => nowMs });

    repo.seedChat({
      id: "chat-1",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      anon_token_a: "tok-a",
      anon_token_b: "tok-b",
      participant_a_id: null,
      participant_b_id: null,
      keep_a: true,
      keep_b: false,
      bound_at: null,
      expires_at: "2026-12-02T10:00:00.000Z",
      last_activity_at: "2026-11-30T09:59:00.000Z",
      created_at: "2026-11-30T09:00:00.000Z",
    });

    repo.seedMessage({
      id: "m1",
      chat_id: "chat-1",
      sender_slot: "a",
      body: "First",
      created_at: "2026-11-30T09:10:00.000Z",
    });
    repo.seedMessage({
      id: "m2",
      chat_id: "chat-1",
      sender_slot: "b",
      body: "Second",
      created_at: "2026-11-30T09:20:00.000Z",
    });

    const delta = await service.poll(
      { chatId: "chat-1", since: "2026-11-30T09:10:00.000Z" },
      makeActor({ deviceId: "dev-b" }),
    );
    expect(delta.role).toBe("b");
    expect(delta.chat.my_keep).toBe(false);
    expect(delta.chat.their_keep).toBe(true);
    expect(delta.chat.waiting_for_join).toBe(false);
    expect(delta.messages).toHaveLength(1);
    expect(delta.messages[0]?.id).toBe("m2");
  });

  it("denies unauthorized actors and cleans up expired chats", async () => {
    const nowMs = Date.parse("2026-11-30T10:00:00.000Z");
    const repo = new InMemoryChatRepository();
    const notifications = new NotificationService({
      realtime: new InMemoryRealtimeAdapter(),
      pushChannels: [new InMemoryPushChannelAdapter("webpush")],
      now: () => nowMs,
    });
    const service = new ChatService({ repo, notifications, now: () => nowMs });

    repo.seedChat({
      id: "chat-active",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: null,
      anon_token_a: "tok-a",
      anon_token_b: null,
      participant_a_id: null,
      participant_b_id: null,
      keep_a: false,
      keep_b: false,
      bound_at: null,
      expires_at: "2026-12-01T10:00:00.000Z",
      last_activity_at: "2026-11-30T09:00:00.000Z",
      created_at: "2026-11-30T09:00:00.000Z",
    });

    await expect(
      service.poll({ chatId: "chat-active" }, makeActor({ deviceId: "dev-intruder" })),
    ).rejects.toBeInstanceOf(ForbiddenError);

    repo.seedChat({
      id: "chat-expired",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: null,
      anon_token_a: "tok-a",
      anon_token_b: null,
      participant_a_id: null,
      participant_b_id: null,
      keep_a: false,
      keep_b: false,
      bound_at: null,
      expires_at: "2026-11-30T09:30:00.000Z",
      last_activity_at: "2026-11-30T09:00:00.000Z",
      created_at: "2026-11-30T09:00:00.000Z",
    });

    await expect(
      service.poll({ chatId: "chat-expired" }, makeActor({ deviceId: "dev-a" })),
    ).rejects.toBeInstanceOf(ExpiredError);
  });

  it("delivers edited and soft-deleted older messages on incremental since-cursor polls via updated_at", async () => {
    let nowMs = Date.parse("2026-11-30T10:00:00.000Z");
    const repo = new InMemoryChatRepository();
    const notifications = new NotificationService({
      realtime: new InMemoryRealtimeAdapter(),
      pushChannels: [new InMemoryPushChannelAdapter("webpush")],
      now: () => nowMs,
    });
    const service = new ChatService({ repo, notifications, now: () => nowMs });

    repo.seedChat({
      id: "chat-edit-poll",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      anon_token_a: "tok-a",
      anon_token_b: "tok-b",
      participant_a_id: null,
      participant_b_id: null,
      keep_a: false,
      keep_b: false,
      bound_at: null,
      expires_at: "2026-12-02T10:00:00.000Z",
      last_activity_at: "2026-11-30T09:59:00.000Z",
      created_at: "2026-11-30T09:00:00.000Z",
    });

    repo.seedMessage({
      id: "m-old",
      chat_id: "chat-edit-poll",
      sender_slot: "a",
      body: "Original text",
      created_at: "2026-11-30T09:10:00.000Z",
      updated_at: "2026-11-30T09:10:00.000Z",
    });

    // Cursor is already past m-old's created_at
    const initialDelta = await service.poll(
      { chatId: "chat-edit-poll", since: "2026-11-30T09:30:00.000Z" },
      makeActor({ deviceId: "dev-b" }),
    );
    expect(initialDelta.messages).toHaveLength(0);

    // Alice edits m-old at 10:00:00Z -> Bob's incremental poll picks up the edited message
    await service.editMessage(
      { chatId: "chat-edit-poll", messageId: "m-old", body: "Edited text" },
      makeActor({ deviceId: "dev-a" }),
    );
    const afterEdit = await service.poll(
      { chatId: "chat-edit-poll", since: "2026-11-30T09:30:00.000Z" },
      makeActor({ deviceId: "dev-b" }),
    );
    expect(afterEdit.messages).toHaveLength(1);
    expect(afterEdit.messages[0]?.body).toBe("Edited text");
    expect(afterEdit.messages[0]?.edited_at).toBe("2026-11-30T10:00:00.000Z");

    // Advance clock to 10:05:00Z, Alice deletes m-old -> Bob's poll since 10:00:00Z picks up deletion
    nowMs = Date.parse("2026-11-30T10:05:00.000Z");
    await service.deleteMessage(
      { chatId: "chat-edit-poll", messageId: "m-old" },
      makeActor({ deviceId: "dev-a" }),
    );
    const afterDelete = await service.poll(
      { chatId: "chat-edit-poll", since: "2026-11-30T10:00:00.000Z" },
      makeActor({ deviceId: "dev-b" }),
    );
    expect(afterDelete.messages).toHaveLength(1);
    expect(afterDelete.messages[0]?.body).toBe("");
    expect(afterDelete.messages[0]?.deleted_at).toBe("2026-11-30T10:05:00.000Z");
  });
});
