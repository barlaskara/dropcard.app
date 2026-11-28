import { describe, expect, it } from "vitest";
import {
  InMemoryPushChannelAdapter,
  InMemoryRealtimeAdapter,
  NotificationService,
} from "../index";

describe("NotificationService", () => {
  it("deduplicates recipients and fans out to Realtime and multiple push channels", async () => {
    const realtime = new InMemoryRealtimeAdapter();
    const webPush = new InMemoryPushChannelAdapter("webpush");
    const fcmPush = new InMemoryPushChannelAdapter("fcm");

    const service = new NotificationService({
      realtime,
      pushChannels: [webPush, fcmPush],
      now: () => 1700000000000,
    });

    await service.dispatchInboxAndPush({
      deviceIds: ["dev-1", "dev-1", null, undefined, " "],
      userIds: ["usr-1", "usr-1"],
      event: {
        id: "ev-1",
        type: "chat_message",
        title: "New message",
        body: "Hello",
        url: "/chat/c1",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      pushPayload: {
        title: "New message",
        body: "Hello",
        url: "/chat/c1",
      },
    });

    expect(realtime.inboxEvents).toHaveLength(1);
    expect(realtime.inboxEvents[0]!.deviceIds).toEqual(["dev-1"]);
    expect(realtime.inboxEvents[0]!.userIds).toEqual(["usr-1"]);
    expect(webPush.deliveries).toHaveLength(1);
    expect(fcmPush.deliveries).toHaveLength(1);
  });

  it("no-ops when no deviceIds or userIds are present", async () => {
    const realtime = new InMemoryRealtimeAdapter();
    const webPush = new InMemoryPushChannelAdapter("webpush");
    const service = new NotificationService({ realtime, pushChannels: [webPush] });

    await service.dispatchInboxAndPush({
      deviceIds: [null, undefined, ""],
      userIds: [],
      event: {
        id: "ev-empty",
        type: "note_claimed",
        title: "Joined",
        body: "Body",
        url: "/chat/c1",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      pushPayload: { title: "Joined", body: "Body" },
    });

    expect(realtime.inboxEvents).toHaveLength(0);
    expect(webPush.deliveries).toHaveLength(0);
  });

  it("controls room state broadcast in notifyNoteClaimed via notifyRoom", async () => {
    const realtime = new InMemoryRealtimeAdapter();
    const webPush = new InMemoryPushChannelAdapter("webpush");
    const service = new NotificationService({
      realtime,
      pushChannels: [webPush],
      now: () => 1700000000000,
    });

    await service.notifyNoteClaimed({
      chatId: "chat-1",
      noteLabel: "Coffee",
      ownerDeviceId: "dev-owner",
      ownerUserId: null,
      actorDeviceId: "dev-guest",
      actorUserId: null,
      notifyRoom: true,
    });

    expect(realtime.chatStates).toHaveLength(1);
    expect(realtime.chatStates[0]!.event).toBe("note_claimed");
    expect(realtime.inboxEvents).toHaveLength(1);
    expect(webPush.deliveries).toHaveLength(1);

    await service.notifyNoteClaimed({
      chatId: "chat-2",
      noteLabel: "Library",
      ownerDeviceId: "dev-owner",
      ownerUserId: null,
      actorDeviceId: "dev-guest",
      actorUserId: null,
      notifyRoom: false,
    });

    expect(realtime.chatStates).toHaveLength(1);
    expect(realtime.inboxEvents).toHaveLength(2);
  });

  it("dispatches both inbox notification and web push in notifyChatKeep when keepRequested", async () => {
    const realtime = new InMemoryRealtimeAdapter();
    const webPush = new InMemoryPushChannelAdapter("webpush");
    const service = new NotificationService({
      realtime,
      pushChannels: [webPush],
      now: () => 1700000000000,
    });

    await service.notifyChatKeep({
      chatId: "chat-keep-1",
      nextKind: "note",
      keepA: true,
      keepB: false,
      actorSlot: "a",
      promoted: false,
      keepRequested: true,
      targetDeviceId: "dev-peer",
      targetUserId: "usr-peer",
      actorDeviceId: "dev-actor",
      actorUserId: "usr-actor",
    });

    expect(realtime.chatStates).toHaveLength(1);
    expect(realtime.chatStates[0]!.event).toBe("keep_updated");
    expect(realtime.inboxEvents).toHaveLength(1);
    expect(realtime.inboxEvents[0]!.event.type).toBe("chat_keep");
    expect(webPush.deliveries).toHaveLength(1);
    expect(webPush.deliveries[0]!.payload.url).toBe("/chat/chat-keep-1");
  });
});
