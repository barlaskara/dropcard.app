import { describe, expect, it } from "vitest";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ExpiredError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../kernel/errors";
import {
  InMemoryPushChannelAdapter,
  InMemoryRealtimeAdapter,
  NotificationService,
} from "../../notifications";
import { InMemorySafetyRepository, SafetyService } from "../../safety";
import {
  ChatService,
  InMemoryChatRepository,
  resolveChatSlot,
} from "../index";

function makeActor(overrides: Partial<ActorIdentity> = {}): ActorIdentity {
  return {
    deviceId: null,
    userId: null,
    requiresRotation: false,
    deviceMismatch: false,
    ...overrides,
  };
}

function setupChats(nowMs = 1_700_000_000_000) {
  const repo = new InMemoryChatRepository();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: () => nowMs,
  });
  const safetyRepo = new InMemorySafetyRepository();
  const safety = new SafetyService({ repo: safetyRepo });
  const service = new ChatService({
    repo,
    notifications,
    safety,
    now: () => nowMs,
  });
  return { repo, realtime, push, safetyRepo, safety, service };
}

describe("ChatService & ChatPolicy", () => {
  it("enforces strict account-bound slot ownership in resolveChatSlot", () => {
    const boundChat = {
      participant_a_id: "user-a",
      participant_b_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
    };

    // Stale deviceId cannot reclaim an account-bound slot without matching userId
    expect(
      resolveChatSlot(boundChat, makeActor({ deviceId: "dev-a" })),
    ).toBeNull();
    expect(
      resolveChatSlot(boundChat, makeActor({ userId: "user-other", deviceId: "dev-a" })),
    ).toBeNull();
    expect(
      resolveChatSlot(boundChat, makeActor({ userId: "user-a" })),
    ).toBe("a");
    // Unbound slot B remains accessible via deviceId
    expect(
      resolveChatSlot(boundChat, makeActor({ deviceId: "dev-b" })),
    ).toBe("b");
  });

  it("lists accessible chats, triggers lazy cleanup for expired chats, and filters incoming_ats", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const actor = makeActor({ deviceId: "dev-a", userId: "usr-a" });

    repo.seedChat({
      id: "chat-live",
      kind: "note",
      qr_code_id: "qr-1",
      keep_a: false,
      keep_b: true,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: null,
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 5000).toISOString(),
      qr_codes: { label: "Spark #123456", message: "Coffee?", short_id: "123456" },
    });

    repo.seedChat({
      id: "chat-kept-contact",
      kind: "contact",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-c",
      participant_a_id: "usr-a",
      participant_b_id: "usr-c",
      bound_at: new Date(nowMs - 40 * 86_400_000).toISOString(),
      last_activity_at: new Date(nowMs - 31 * 86_400_000).toISOString(),
      created_at: new Date(nowMs - 40 * 86_400_000).toISOString(),
    });

    repo.seedChat({
      id: "chat-expired-unkept",
      kind: "note",
      qr_code_id: null,
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: "dev-d",
      participant_a_id: null,
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs - 31 * 86_400_000).toISOString(),
      created_at: new Date(nowMs - 40 * 86_400_000).toISOString(),
    });

    repo.seedMessage({
      id: "m1",
      chat_id: "chat-live",
      sender_slot: "a",
      body: "Coffee?",
      created_at: new Date(nowMs - 4000).toISOString(),
    });
    repo.seedMessage({
      id: "m2",
      chat_id: "chat-live",
      sender_slot: "b",
      body: "Yes!",
      created_at: new Date(nowMs - 1000).toISOString(),
    });

    const out = await service.list(actor);
    expect(out.chats.map((c) => c.id)).toEqual(["chat-live", "chat-kept-contact"]);
    expect(out.chats[0]!.label).toBe("Note #123456");
    expect(out.chats[0]!.incoming_ats).toHaveLength(1);
    expect(out.chats[0]!.last_from_me).toBe(false);
    expect(repo.cleanedUpChatIds).toContain("chat-expired-unkept");
    expect(repo.cleanedUpChatIds).not.toContain("chat-kept-contact");
  });

  it("handles get synthetic opener, expired/forbidden errors, and send notifications", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, realtime, push, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const bob = makeActor({ deviceId: "dev-b", userId: "usr-b" });
    const outsider = makeActor({ deviceId: "dev-x", userId: "usr-x" });

    repo.seedChat({
      id: "chat-1",
      kind: "note",
      qr_code_id: "qr-1",
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(nowMs).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 10_000).toISOString(),
      qr_codes: { message: "Secret opener", short_id: "654321" },
    });

    await expect(service.get({ chatId: "missing" }, alice)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get({ chatId: "chat-1" }, outsider)).rejects.toBeInstanceOf(ForbiddenError);

    const fetched = await service.get({ chatId: "chat-1" }, bob);
    expect(fetched.role).toBe("b");
    expect(fetched.messages).toHaveLength(1);
    expect(fetched.messages[0]!.id).toBe("opener-chat-1");

    const sent = await service.send({ chatId: "chat-1", body: "On my way" }, alice);
    expect(sent.ok).toBe(true);
    expect(sent.message.sender_slot).toBe("a");

    await Promise.resolve();
    expect(realtime.chatMessages).toHaveLength(1);
    // Inbox sync includes both recipient and sender sibling devices
    expect(realtime.inboxEvents[0]!.userIds).toEqual(["usr-b", "usr-a"]);
    // Push targets ONLY recipient, never sender
    expect(push.deliveries).toHaveLength(1);
    expect(push.deliveries[0]!.userIds).toEqual(["usr-b"]);

    // Registered users' joined note chat stays alive even after 31 days of inactivity (WhatsApp-style)
    const staleIso = new Date(nowMs - 31 * 86_400_000).toISOString();
    repo.chats.get("chat-1")!.last_activity_at = staleIso;
    repo.chats.get("chat-1")!.created_at = staleIso;
    const stillActiveForRegistered = await service.send(
      { chatId: "chat-1", body: "Still active after 31d" },
      alice,
    );
    expect(stillActiveForRegistered.ok).toBe(true);
    expect(repo.cleanedUpChatIds).not.toContain("chat-1");

    // Unjoined pending note inactive past 30 days triggers cleanup + ExpiredError
    repo.seedChat({
      id: "chat-pending-expired",
      kind: "note",
      qr_code_id: "qr-pending-expired",
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: staleIso,
      created_at: staleIso,
    });
    await expect(
      service.send({ chatId: "chat-pending-expired", body: "Too late" }, alice),
    ).rejects.toBeInstanceOf(ExpiredError);
    expect(repo.cleanedUpChatIds).toContain("chat-pending-expired");
  });

  it("preserves incoming_ats after >40 own messages and resolves peer_name", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });

    repo.seedProfile("usr-b", "Lina");
    repo.seedChat({
      id: "chat-busy",
      kind: "contact",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(nowMs).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 100_000).toISOString(),
    });

    repo.seedMessage({
      id: "m-peer",
      chat_id: "chat-busy",
      sender_slot: "b",
      body: "Earlier peer msg",
      created_at: new Date(nowMs - 90_000).toISOString(),
    });
    for (let i = 0; i < 45; i++) {
      repo.seedMessage({
        id: `m-own-${i}`,
        chat_id: "chat-busy",
        sender_slot: "a",
        body: `Own ${i}`,
        created_at: new Date(nowMs - (45 - i) * 1000).toISOString(),
      });
    }

    const listed = await service.list(alice);
    expect(listed.chats).toHaveLength(1);
    expect(listed.chats[0]!.incoming_ats).toHaveLength(1);
    expect(listed.chats[0]!.message_count).toBe(46);
    expect(listed.chats[0]!.peer_name).toBe("Lina");

    const fetched = await service.get({ chatId: "chat-busy" }, alice);
    expect(fetched.chat.peer_name).toBe("Lina");
  });

  it("enforces 4-reply quota for anonymous receivers, keeps droppers unrestricted, blocks links, handles freeze & leave", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, safety, service } = setupChats(nowMs);
    const dropper = makeActor({ deviceId: "dev-drop", userId: "usr-drop" });
    const anonReceiver = makeActor({ deviceId: "dev-recv", userId: null });

    repo.seedChat({
      id: "chat-quota",
      kind: "note",
      qr_code_id: "qr-q",
      device_a: "dev-drop",
      device_b: "dev-recv",
      participant_a_id: "usr-drop",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 10_000).toISOString(),
      qr_codes: { message: "First note", short_id: "111222" },
    });

    // Dropper can send follow-ups even before receiver replies
    for (let i = 1; i <= 5; i++) {
      const s = await service.send({ chatId: "chat-quota", body: `Dropper follow-up ${i}` }, dropper);
      expect(s.ok).toBe(true);
    }

    // Links are rejected; @handles and decimals are allowed
    await expect(
      service.send({ chatId: "chat-quota", body: "Visit https://spam.example.com" }, anonReceiver),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ValidationError && err.details?.code === "LINK_NOT_ALLOWED",
    );
    await service.send({ chatId: "chat-quota", body: "Ping @alex, I am 3.5 km away" }, anonReceiver);

    // Replies 2, 3, 4 succeed; reply #5 triggers STEP_UP_VERIFICATION_REQUIRED
    for (let i = 2; i <= 4; i++) {
      await service.send({ chatId: "chat-quota", body: `Receiver reply ${i}` }, anonReceiver);
    }
    const afterFour = await service.get({ chatId: "chat-quota" }, anonReceiver);
    expect(afterFour.chat.anon_replies_used).toBe(4);
    expect(afterFour.chat.anon_replies_limit).toBe(4);
    expect(afterFour.paywall).toBe(true);

    await expect(
      service.send({ chatId: "chat-quota", body: "Reply number 5" }, anonReceiver),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ForbiddenError &&
        err.details?.code === "STEP_UP_VERIFICATION_REQUIRED",
    );

    // Block & freeze hides chat from list() and prevents sending
    repo.chats.get("chat-quota")!.frozen_at = new Date(nowMs).toISOString();
    expect((await service.list(dropper)).chats).toHaveLength(0);
    await expect(
      service.send({ chatId: "chat-quota", body: "Blocked" }, dropper),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // First leave soft-leaves for dropper; second leave from receiver hard-deletes chat
    expect(safety).toBeDefined();
    await service.leave({ chatId: "chat-quota" }, dropper);
    expect(repo.chats.get("chat-quota")?.left_a_at).toBeTruthy();
    expect(repo.cleanedUpChatIds).not.toContain("chat-quota");
    await service.leave({ chatId: "chat-quota" }, anonReceiver);
    expect(repo.cleanedUpChatIds).toContain("chat-quota");
  });

  it("supports per-side soft deletion ('party left') without OS push, hard-deletes on second leave or pending note, and private per-side rename", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, realtime, push, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const bob = makeActor({ deviceId: "dev-b", userId: "usr-b" });

    repo.seedChat({
      id: "chat-pair",
      kind: "contact",
      qr_code_id: null,
      keep_a: true,
      keep_b: true,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(nowMs).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 20_000).toISOString(),
    });
    repo.seedMessage({
      id: "m-alice",
      chat_id: "chat-pair",
      sender_slot: "a",
      body: "Hey Bob!",
      created_at: new Date(nowMs - 10_000).toISOString(),
    });
    repo.seedMessage({
      id: "m-bob",
      chat_id: "chat-pair",
      sender_slot: "b",
      body: "Hi Alice!",
      created_at: new Date(nowMs - 5_000).toISOString(),
    });

    // Private per-side titles (link validation + independent slots + reset to null)
    await expect(
      service.rename({ chatId: "chat-pair", title: "see example.com" }, alice),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ValidationError && err.details?.code === "LINK_NOT_ALLOWED",
    );
    const renamedAlice = await service.rename({ chatId: "chat-pair", title: "  Coffee Bob  " }, alice);
    expect(renamedAlice).toEqual({ ok: true, custom_title: "Coffee Bob" });

    expect((await service.get({ chatId: "chat-pair" }, alice)).chat.custom_title).toBe("Coffee Bob");
    expect((await service.get({ chatId: "chat-pair" }, bob)).chat.custom_title).toBeNull();
    expect((await service.list(alice)).chats[0]!.custom_title).toBe("Coffee Bob");

    const resetAlice = await service.rename({ chatId: "chat-pair", title: "   " }, alice);
    expect(resetAlice).toEqual({ ok: true, custom_title: null });

    // Alice leaves: Alice loses access, Bob keeps full history + peer_left = true, zero push notifications
    await service.leave({ chatId: "chat-pair" }, alice);
    expect((await service.list(alice)).chats).toHaveLength(0);
    await expect(service.get({ chatId: "chat-pair" }, alice)).rejects.toBeInstanceOf(NotFoundError);

    const bobList = await service.list(bob);
    expect(bobList.chats).toHaveLength(1);
    expect(bobList.chats[0]!.peer_left).toBe(true);

    const bobGet = await service.get({ chatId: "chat-pair" }, bob);
    expect(bobGet.chat.peer_left).toBe(true);
    expect(bobGet.messages.map((m) => m.body)).toEqual(["Hey Bob!", "Hi Alice!"]);

    await expect(
      service.send({ chatId: "chat-pair", body: "Are you still there?" }, bob),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ForbiddenError && err.details?.code === "PEER_LEFT",
    );
    expect(realtime.chatStates.some((s) => s.chatId === "chat-pair" && s.event === "chat_left")).toBe(true);
    expect(push.deliveries).toHaveLength(0);

    // Bob now deletes -> hard-deletes chat-pair
    await service.leave({ chatId: "chat-pair" }, bob);
    expect(repo.cleanedUpChatIds).toContain("chat-pair");

    // Unjoined pending note hard-deletes immediately on leave
    repo.seedChat({
      id: "chat-pending",
      kind: "note",
      qr_code_id: "qr-pending",
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs).toISOString(),
    });
    await service.leave({ chatId: "chat-pending" }, alice);
    expect(repo.cleanedUpChatIds).toContain("chat-pending");
  });

  it("keeps unjoined pending chats active until qr_codes.expires_at passes, then expires and cleans up", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });

    repo.seedChat({
      id: "chat-unjoined-7d",
      kind: "note",
      qr_code_id: "qr-unjoined-7d",
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs).toISOString(),
      qr_codes: {
        message: "Pending opener",
        short_id: "777888",
        expires_at: new Date(nowMs + 7 * 24 * 3600 * 1000).toISOString(),
      },
    });

    const listed = await service.list(alice);
    expect(listed.chats).toHaveLength(1);
    expect(listed.chats[0]?.waiting_for_join).toBe(true);

    const fetched = await service.get({ chatId: "chat-unjoined-7d" }, alice);
    expect(fetched.chat.waiting_for_join).toBe(true);

    // Once the linked QR expires after 7 days, unjoined pending chat expires and triggers cleanup
    repo.chats.get("chat-unjoined-7d")!.qr_codes!.expires_at = new Date(nowMs - 1000).toISOString();
    await expect(service.get({ chatId: "chat-unjoined-7d" }, alice)).rejects.toBeInstanceOf(
      ExpiredError,
    );
    expect(repo.cleanedUpChatIds).toContain("chat-unjoined-7d");
  });

  it("deletes qr_codes immediately on 1-to-1 leave or creator leave, while keeping multi-claim qr_codes when receiver leaves", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const bob = makeActor({ deviceId: "dev-b", userId: "usr-b" });

    // 1-to-1 chat: even if receiver (slot B) leaves first, qr_codes is deleted immediately
    repo.seedChat({
      id: "chat-1on1",
      kind: "note",
      qr_code_id: "qr-1on1",
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(nowMs).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs).toISOString(),
      qr_codes: { message: "Hi", short_id: "111222", claim_limit: 1, claims_used: 1 },
    });

    await service.leave({ chatId: "chat-1on1" }, bob);
    expect(repo.deletedQrCodeIds).toContain("qr-1on1");
    expect(repo.chats.get("chat-1on1")?.left_b_at).toBeTruthy();

    // Multi-claim chat with remaining slots: receiver leaving preserves qr_codes; creator leaving deletes it
    repo.seedChat({
      id: "chat-multi",
      kind: "note",
      qr_code_id: "qr-multi",
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(nowMs).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs).toISOString(),
      qr_codes: { message: "Multi", short_id: "333444", claim_limit: 3, claims_used: 1 },
    });

    await service.leave({ chatId: "chat-multi" }, bob);
    expect(repo.deletedQrCodeIds).not.toContain("qr-multi");

    // Creator (slot A) leaves -> hard-deletes chat (since peer already left) AND force-deletes qr_codes
    await service.leave({ chatId: "chat-multi" }, alice);
    expect(repo.deletedQrCodeIds).toContain("qr-multi");
    expect(repo.cleanedUpChatIds).toContain("chat-multi");
  });

  it("supports editing and soft-deleting individual messages with ownership, link blocking, and anon quota preservation", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, realtime, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const anonBob = makeActor({ deviceId: "dev-b", userId: null });

    repo.seedChat({
      id: "chat-msg-ops",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs).toISOString(),
    });

    const sentA = await service.send(
      { chatId: "chat-msg-ops", body: "Line 1\nLine 2" },
      alice,
    );
    const sentB = await service.send(
      { chatId: "chat-msg-ops", body: "Bob reply 1" },
      anonBob,
    );

    // Peer cannot edit or delete Alice's message
    await expect(
      service.editMessage(
        { chatId: "chat-msg-ops", messageId: sentA.message.id, body: "Hijacked" },
        anonBob,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteMessage(
        { chatId: "chat-msg-ops", messageId: sentA.message.id },
        anonBob,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Link blocking enforced on edit
    await expect(
      service.editMessage(
        { chatId: "chat-msg-ops", messageId: sentA.message.id, body: "Check https://evil.test" },
        alice,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Alice edits her own message (multiline preserved)
    const edited = await service.editMessage(
      { chatId: "chat-msg-ops", messageId: sentA.message.id, body: "Updated line 1\nLine 2" },
      alice,
    );
    expect(edited.ok).toBe(true);
    expect(edited.message.body).toBe("Updated line 1\nLine 2");
    expect(edited.message.edited_at).toBe(new Date(nowMs).toISOString());
    expect(realtime.chatMessages.at(-1)?.message.body).toBe("Updated line 1\nLine 2");

    // Bob soft-deletes his own message -> body wiped, deleted_at set, idempotent re-delete
    const deleted = await service.deleteMessage(
      { chatId: "chat-msg-ops", messageId: sentB.message.id },
      anonBob,
    );
    expect(deleted.ok).toBe(true);
    expect(deleted.message.body).toBe("");
    expect(deleted.message.deleted_at).toBe(new Date(nowMs).toISOString());

    const deletedAgain = await service.deleteMessage(
      { chatId: "chat-msg-ops", messageId: sentB.message.id },
      anonBob,
    );
    expect(deletedAgain.message.deleted_at).toBe(new Date(nowMs).toISOString());

    // Deleted message cannot be edited
    await expect(
      service.editMessage(
        { chatId: "chat-msg-ops", messageId: sentB.message.id, body: "Revive" },
        anonBob,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Unknown message id -> NotFoundError
    await expect(
      service.deleteMessage(
        { chatId: "chat-msg-ops", messageId: "00000000-0000-4000-8000-000000000099" },
        alice,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Deleting a reply does NOT reset the 4-reply anonymous quota (still counts as 1 used)
    const bobView = await service.get({ chatId: "chat-msg-ops" }, anonBob);
    expect(bobView.chat.anon_replies_used).toBe(1);
    expect(bobView.chat.anon_replies_limit).toBe(4);
  });

  it("handles 7d auto-archive, manual archive/restore (resetting 30d clock & QR expiry), auto-unarchive on send, one-sided keep 30d auto-leave, and batchLeave", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    let currentNow = 1_700_000_000_000;
    const repo = new InMemoryChatRepository();
    const realtime = new InMemoryRealtimeAdapter();
    const push = new InMemoryPushChannelAdapter("webpush");
    const notifications = new NotificationService({
      realtime,
      pushChannels: [push],
      now: () => currentNow,
    });
    const service = new ChatService({
      repo,
      notifications,
      now: () => currentNow,
    });

    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const bob = makeActor({ deviceId: "dev-b", userId: "usr-b" });

    // 1. Registered users' joined note idle for 8 days -> NEVER auto-archived, auto_delete_at = null
    repo.seedChat({
      id: "chat-idle-8d",
      kind: "note",
      qr_code_id: null,
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: new Date(currentNow - 8 * DAY).toISOString(),
      last_activity_at: new Date(currentNow - 8 * DAY).toISOString(),
      created_at: new Date(currentNow - 8 * DAY).toISOString(),
    });

    // 2. Pending note idle for 8 days with 22d left on QR -> auto-archived; restore resets clock & extends QR to 30d
    repo.seedChat({
      id: "chat-pending-8d",
      kind: "note",
      qr_code_id: "qr-pending-8d",
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(currentNow - 8 * DAY).toISOString(),
      created_at: new Date(currentNow - 8 * DAY).toISOString(),
      qr_codes: {
        message: "Still waiting",
        short_id: "888999",
        claim_limit: 1,
        claims_used: 0,
        expires_at: new Date(currentNow + 22 * DAY).toISOString(),
      },
    });

    // 3. Registered Alice + anonymous Bob contact chat idle for 8 days
    repo.seedChat({
      id: "chat-reg-anon-contact",
      kind: "contact",
      qr_code_id: null,
      keep_a: true,
      keep_b: true,
      device_a: "dev-a",
      device_b: "dev-anon-b",
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: new Date(currentNow - 8 * DAY).toISOString(),
      last_activity_at: new Date(currentNow - 8 * DAY).toISOString(),
      created_at: new Date(currentNow - 8 * DAY).toISOString(),
    });
    repo.seedMessage({
      id: "m-alice-contact",
      chat_id: "chat-reg-anon-contact",
      sender_slot: "a",
      body: "Alice contact msg",
      created_at: new Date(currentNow - 8 * DAY).toISOString(),
    });
    repo.seedMessage({
      id: "m-anon-contact",
      chat_id: "chat-reg-anon-contact",
      sender_slot: "b",
      body: "Anon secret msg",
      created_at: new Date(currentNow - 8 * DAY).toISOString(),
    });

    const anonBob = makeActor({ deviceId: "dev-anon-b", userId: null });

    const aliceList = await service.list(alice);
    const idleA = aliceList.chats.find((c) => c.id === "chat-idle-8d")!;
    const pendA = aliceList.chats.find((c) => c.id === "chat-pending-8d")!;
    const regAnonA = aliceList.chats.find((c) => c.id === "chat-reg-anon-contact")!;

    expect(idleA.archived).toBe(false);
    expect(idleA.auto_archived).toBe(false);
    expect(idleA.auto_delete_at).toBeNull();
    expect(pendA.archived).toBe(true);
    expect(pendA.auto_archived).toBe(true);
    expect(pendA.auto_delete_at).toBe(new Date(currentNow + 22 * DAY).toISOString());
    expect(regAnonA.archived).toBe(false);
    expect(regAnonA.auto_delete_at).toBeNull();

    // Anonymous Bob never gets auto-archived on a joined contact, but sees 30d auto_delete_at
    const anonBobList = await service.list(anonBob);
    const regAnonB = anonBobList.chats.find((c) => c.id === "chat-reg-anon-contact")!;
    expect(regAnonB.archived).toBe(false);
    expect(regAnonB.auto_archived).toBe(false);
    expect(regAnonB.auto_delete_at).toBe(new Date(currentNow + 22 * DAY).toISOString());

    // Manual restore of pending note resets 7d/30d clock & extends QR expiry to +30d
    await service.archive({ chatIds: ["chat-pending-8d"], archived: false }, alice);
    const pendAfterRestore = (await service.get({ chatId: "chat-pending-8d" }, alice)).chat;
    expect(pendAfterRestore.archived).toBe(false);
    expect(pendAfterRestore.auto_delete_at).toBe(new Date(currentNow + 30 * DAY).toISOString());
    expect(repo.chats.get("chat-pending-8d")?.qr_codes?.expires_at).toBe(
      new Date(currentNow + 30 * DAY).toISOString(),
    );

    // Manual archive + new message auto-unarchives both sides
    await service.archive({ chatIds: ["chat-idle-8d"], archived: true }, alice);
    expect((await service.get({ chatId: "chat-idle-8d" }, alice)).chat.archived).toBe(true);
    await service.send({ chatId: "chat-idle-8d", body: "Hey again!" }, bob);
    expect((await service.get({ chatId: "chat-idle-8d" }, alice)).chat.archived).toBe(false);
    expect((await service.get({ chatId: "chat-idle-8d" }, bob)).chat.archived).toBe(false);

    // Advance 31 days:
    // - chat-pending-8d hard-deleted
    // - chat-idle-8d (registered-to-registered) remains completely intact
    // - chat-reg-anon-contact purges ONLY anonymous Bob's slot & messages; Alice sees peer_deleted=true and keeps her messages!
    currentNow += 31 * DAY;
    const aliceAfter31 = await service.list(alice);
    expect(repo.cleanedUpChatIds).toContain("chat-pending-8d");
    expect(repo.cleanedUpChatIds).not.toContain("chat-idle-8d");
    expect(repo.cleanedUpChatIds).not.toContain("chat-reg-anon-contact");

    const idleAfter31 = aliceAfter31.chats.find((c) => c.id === "chat-idle-8d")!;
    expect(idleAfter31).toBeTruthy();
    expect(idleAfter31.peer_left).toBe(false);
    expect(idleAfter31.auto_delete_at).toBeNull();

    const regAnonAfter31 = aliceAfter31.chats.find((c) => c.id === "chat-reg-anon-contact")!;
    expect(regAnonAfter31).toBeTruthy();
    expect(regAnonAfter31.waiting_for_join).toBe(false);
    expect(regAnonAfter31.peer_left).toBe(true);
    expect(regAnonAfter31.peer_deleted).toBe(true);

    const regAnonThread = await service.get({ chatId: "chat-reg-anon-contact" }, alice);
    expect(regAnonThread.chat.peer_deleted).toBe(true);
    expect(regAnonThread.messages.map((m) => m.id)).toEqual(["m-alice-contact"]);
    expect(repo.messages.some((m) => m.id === "m-anon-contact")).toBe(false);
    await expect(service.get({ chatId: "chat-reg-anon-contact" }, anonBob)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    // Seed a fresh pending note with QR, then batchLeave removes both remaining chats and cleans up the note QR
    repo.seedChat({
      id: "chat-batch-pending",
      kind: "note",
      qr_code_id: "qr-batch-pending",
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(currentNow).toISOString(),
      created_at: new Date(currentNow).toISOString(),
      qr_codes: {
        message: "Batch delete me",
        short_id: "999000",
        claim_limit: 1,
        claims_used: 0,
        expires_at: new Date(currentNow + 30 * DAY).toISOString(),
      },
    });
    const batch = await service.batchLeave(
      { chatIds: ["chat-batch-pending", "chat-reg-anon-contact"] },
      alice,
    );
    expect(batch.ok).toBe(true);
    expect(batch.removedIds).toEqual(["chat-batch-pending", "chat-reg-anon-contact"]);
    expect(repo.deletedQrCodeIds).toContain("qr-batch-pending");
    expect((await service.list(alice)).chats.map((c) => c.id)).toEqual(["chat-idle-8d"]);
  });

  it("honors custom centralized ChatRetentionConfig timers", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    let currentNow = 1_700_000_000_000;
    const repo = new InMemoryChatRepository();
    const notifications = new NotificationService({
      realtime: new InMemoryRealtimeAdapter(),
      pushChannels: [],
      now: () => currentNow,
    });
    const service = new ChatService({
      repo,
      notifications,
      now: () => currentNow,
      retention: {
        pendingNoteArchiveDays: 3,
        pendingNoteDeleteDays: 10,
        anonUserInactivityDeleteDays: 14,
      },
    });
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });

    repo.seedChat({
      id: "chat-custom-pending",
      kind: "note",
      qr_code_id: "qr-custom",
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(currentNow - 4 * DAY).toISOString(),
      created_at: new Date(currentNow - 4 * DAY).toISOString(),
      qr_codes: {
        message: "Custom pending",
        short_id: "112233",
        claim_limit: 1,
        claims_used: 0,
        expires_at: new Date(currentNow + 6 * DAY).toISOString(),
      },
    });

    const listed = await service.list(alice);
    expect(listed.chats[0]?.archived).toBe(true);
    expect(listed.chats[0]?.auto_archived).toBe(true);
    expect(listed.chats[0]?.auto_delete_at).toBe(new Date(currentNow + 6 * DAY).toISOString());

    currentNow += 7 * DAY; // 11 days total > 10d custom delete limit
    await service.list(alice);
    expect(repo.cleanedUpChatIds).toContain("chat-custom-pending");
  });

  it("paginates chat messages with limit/before/hasMore while preserving accurate anonymous receiver quota", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const anonBob = makeActor({ deviceId: "dev-b", userId: null });

    repo.seedChat({
      id: "chat-paged",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(nowMs).toISOString(),
      created_at: new Date(nowMs - 60_000).toISOString(),
    });

    // Seed 2 replies from Bob at the beginning, then 5 messages from Alice
    for (let i = 0; i < 2; i++) {
      repo.seedMessage({
        id: `b-${i}`,
        chat_id: "chat-paged",
        sender_slot: "b",
        body: `Bob ${i}`,
        created_at: new Date(nowMs - (10 - i) * 1000).toISOString(),
      });
    }
    for (let i = 0; i < 5; i++) {
      repo.seedMessage({
        id: `a-${i}`,
        chat_id: "chat-paged",
        sender_slot: "a",
        body: `Alice ${i}`,
        created_at: new Date(nowMs - (5 - i) * 1000).toISOString(),
      });
    }

    // Request latest 3 messages -> only Alice 2,3,4 returned, hasMore=true, Bob's quota still reports 2!
    const page1 = await service.get({ chatId: "chat-paged", limit: 3 }, anonBob);
    expect(page1.hasMore).toBe(true);
    expect(page1.messages.map((m) => m.id)).toEqual(["a-2", "a-3", "a-4"]);
    expect(page1.chat.anon_replies_used).toBe(2);
    expect(page1.chat.anon_replies_limit).toBe(4);

    // Load older page before a-2
    const page2 = await service.get(
      { chatId: "chat-paged", limit: 3, before: page1.messages[0]!.created_at },
      alice,
    );
    expect(page2.hasMore).toBe(true);
    expect(page2.messages.map((m) => m.id)).toEqual(["b-1", "a-0", "a-1"]);

    // Final oldest page
    const page3 = await service.get(
      { chatId: "chat-paged", limit: 3, before: page2.messages[0]!.created_at },
      alice,
    );
    expect(page3.hasMore).toBe(false);
    expect(page3.messages.map((m) => m.id)).toEqual(["b-0"]);
  });

  it("returns unchanged: true when chat list fingerprint matches and invalidates on state change", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    let currentNow = 1_700_000_000_000;
    const repo = new InMemoryChatRepository();
    const notifications = new NotificationService({
      realtime: new InMemoryRealtimeAdapter(),
      pushChannels: [],
      now: () => currentNow,
    });
    const service = new ChatService({ repo, notifications, now: () => currentNow });
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });

    repo.seedChat({
      id: "chat-fp",
      kind: "note",
      qr_code_id: "qr-fp",
      keep_a: false,
      keep_b: false,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: new Date(currentNow).toISOString(),
      created_at: new Date(currentNow).toISOString(),
      qr_codes: {
        message: "Pending fp",
        short_id: "445566",
        claim_limit: 1,
        claims_used: 0,
        expires_at: new Date(currentNow + 30 * DAY).toISOString(),
      },
    });

    const first = await service.list(alice);
    expect(first.unchanged).toBe(false);
    expect(first.fingerprint).toBeTruthy();
    expect(first.chats).toHaveLength(1);

    // Same state -> lightweight unchanged response
    const same = await service.list(alice, { fingerprint: first.fingerprint });
    expect(same).toEqual({
      chats: [],
      fingerprint: first.fingerprint,
      unchanged: true,
    });

    // Rename invalidates fingerprint
    await service.rename({ chatId: "chat-fp", title: "Alex" }, alice);
    const afterRename = await service.list(alice, { fingerprint: first.fingerprint });
    expect(afterRename.unchanged).toBe(false);
    expect(afterRename.fingerprint).not.toBe(first.fingerprint);
    expect(afterRename.chats[0]?.custom_title).toBe("Alex");

    // Archive invalidates fingerprint
    await service.archive({ chatIds: ["chat-fp"], archived: true }, alice);
    const afterArchive = await service.list(alice, { fingerprint: afterRename.fingerprint });
    expect(afterArchive.unchanged).toBe(false);
    expect(afterArchive.chats[0]?.archived).toBe(true);

    // Unarchive & cross 7d auto-archive threshold invalidates fingerprint
    await service.archive({ chatIds: ["chat-fp"], archived: false }, alice);
    const afterRestore = await service.list(alice);
    currentNow += 8 * DAY;
    const afterAutoArchive = await service.list(alice, { fingerprint: afterRestore.fingerprint });
    expect(afterAutoArchive.unchanged).toBe(false);
    expect(afterAutoArchive.chats[0]?.auto_archived).toBe(true);

    // Empty actor still supports fingerprint check
    const empty1 = await service.list(makeActor());
    expect(empty1.unchanged).toBe(false);
    const empty2 = await service.list(makeActor(), { fingerprint: empty1.fingerprint });
    expect(empty2).toEqual({ chats: [], fingerprint: empty1.fingerprint, unchanged: true });
  });

  it("never hides, expires, or deletes contacts or kept notes after >30d inactivity", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ deviceId: "dev-a", userId: "usr-a" });
    const oldIso = new Date(nowMs - 60 * 86_400_000).toISOString();

    repo.seedChat({
      id: "contact-legacy",
      kind: "contact",
      qr_code_id: null,
      keep_a: true,
      keep_b: true,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: oldIso,
      last_activity_at: oldIso,
      created_at: oldIso,
    });

    repo.seedChat({
      id: "note-kept-legacy",
      kind: "note",
      qr_code_id: null,
      keep_a: true,
      keep_b: true,
      device_a: "dev-a",
      device_b: "dev-c",
      participant_a_id: "usr-a",
      participant_b_id: "usr-c",
      bound_at: oldIso,
      last_activity_at: oldIso,
      created_at: oldIso,
    });

    const listed = await service.list(alice);
    expect(listed.chats.map((c) => c.id)).toEqual(["contact-legacy", "note-kept-legacy"]);
    expect(repo.cleanedUpChatIds).toEqual([]);

    const fetchedContact = await service.get({ chatId: "contact-legacy" }, alice);
    expect(fetchedContact.chat.id).toBe("contact-legacy");
    const sentContact = await service.send({ chatId: "contact-legacy", body: "Hey!" }, alice);
    expect(sentContact.ok).toBe(true);

    const fetchedNote = await service.get({ chatId: "note-kept-legacy" }, alice);
    expect(fetchedNote.chat.id).toBe("note-kept-legacy");
    const sentNote = await service.send({ chatId: "note-kept-legacy", body: "Still here" }, alice);
    expect(sentNote.ok).toBe(true);

    expect(repo.cleanedUpChatIds).toEqual([]);
  });

  it("advances last_read_<slot>_at on markRead and get without touching last_activity_at", async () => {
    const nowMs = Date.parse("2026-12-24T12:00:00.000Z");
    const { repo, service } = setupChats(nowMs);
    const oldActivityIso = new Date(nowMs - 10 * 86_400_000).toISOString();
    const alice = makeActor({ userId: "usr-a", deviceId: "dev-a" });

    repo.seedChat({
      id: "chat-read-test",
      kind: "contact",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: oldActivityIso,
      last_activity_at: oldActivityIso,
      created_at: oldActivityIso,
      last_read_a_at: oldActivityIso,
    });

    const markRes = await service.markRead(
      { chatId: "chat-read-test", readAt: new Date(nowMs - 60_000).toISOString() },
      alice,
    );
    expect(markRes.ok).toBe(true);
    const chatAfterMark = await repo.findChatById("chat-read-test");
    expect(chatAfterMark?.last_activity_at).toBe(oldActivityIso);
    expect(chatAfterMark?.last_read_a_at).toBe(new Date(nowMs - 60_000).toISOString());

    await service.get({ chatId: "chat-read-test" }, alice);
    // Allow fire-and-forget microtask to flush
    await Promise.resolve();
    const chatAfterGet = await repo.findChatById("chat-read-test");
    expect(chatAfterGet?.last_activity_at).toBe(oldActivityIso);
    expect(chatAfterGet?.last_read_a_at).toBe(new Date(nowMs).toISOString());

    const listed = await service.list(alice);
    expect(listed.chats[0]?.my_last_read_at).toBe(new Date(nowMs).toISOString());
  });

  it("attaches batched peer_avatar on list/get, updates fingerprint on change, and omits for pending or deleted peers", async () => {
    const nowMs = Date.parse("2026-12-26T12:00:00.000Z");
    const iso = new Date(nowMs).toISOString();
    const { repo, service } = setupChats(nowMs);
    const alice = makeActor({ userId: "usr-a", deviceId: "dev-a" });

    repo.seedProfile("usr-b", "Bob", {
      avatar_mode: "photo",
      photo_url: "/api/profile/avatar/usr-b/avatar-1.jpg",
      avatar_seed: "seed-bob",
      avatar_config: { hairStyle: 2 },
      anonymity: 0.25,
    });

    repo.seedChat({
      id: "chat-contact-photo",
      kind: "contact",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-b",
      participant_a_id: "usr-a",
      participant_b_id: "usr-b",
      bound_at: iso,
      last_activity_at: iso,
      created_at: iso,
    });
    repo.seedChat({
      id: "chat-note-pending",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: null,
      last_activity_at: iso,
      created_at: iso,
    });
    repo.seedChat({
      id: "chat-peer-deleted",
      kind: "contact",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: null,
      participant_a_id: "usr-a",
      participant_b_id: null,
      left_b_at: iso,
      bound_at: iso,
      last_activity_at: iso,
      created_at: iso,
    });
    repo.seedChat({
      id: "chat-anon-qr",
      kind: "note",
      qr_code_id: null,
      device_a: "dev-a",
      device_b: "dev-anon",
      participant_a_id: "usr-a",
      participant_b_id: null,
      bound_at: iso,
      last_activity_at: iso,
      created_at: iso,
    });

    const firstList = await service.list(alice);
    const byId = new Map(firstList.chats.map((c) => [c.id, c]));

    expect(byId.get("chat-contact-photo")?.peer_avatar).toEqual({
      mode: "photo",
      seed: "seed-bob",
      config: { hairStyle: 2 },
      photo_url: "/api/profile/avatar/usr-b/avatar-1.jpg",
      anonymity: 0.25,
    });
    expect(byId.get("chat-note-pending")?.peer_avatar).toBeNull();
    expect(byId.get("chat-peer-deleted")?.peer_avatar).toBeNull();
    expect(byId.get("chat-anon-qr")?.peer_avatar).toEqual({
      mode: "cartoon",
      seed: "chat-anon-qr",
      config: null,
      photo_url: null,
      anonymity: 0,
    });

    const detail = await service.get({ chatId: "chat-contact-photo" }, alice);
    expect(detail.chat.peer_avatar).toEqual(byId.get("chat-contact-photo")?.peer_avatar);

    // Updating peer avatar must change the list fingerprint
    repo.seedProfile("usr-b", "Bob", {
      avatar_mode: "cartoon",
      photo_url: null,
      avatar_seed: "seed-bob-2",
      anonymity: 0,
    });
    const updatedList = await service.list(alice, { fingerprint: firstList.fingerprint });
    expect(updatedList.unchanged).toBe(false);
    expect(updatedList.fingerprint).not.toBe(firstList.fingerprint);
  });
});
