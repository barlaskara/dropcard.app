import { describe, expect, it } from "vitest";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ConflictError,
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
import {
  ContactService,
  InMemoryContactRepository,
  STALE_CONTACT_REQUEST_TTL_MS,
} from "../index";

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

function setupContacts(nowMs = 1_700_000_000_000) {
  const repo = new InMemoryContactRepository();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: () => nowMs,
  });
  let seq = 0;
  const service = new ContactService({
    repo,
    notifications,
    now: () => nowMs,
    generateShortId: () => `CODE00${++seq}`,
  });
  return { repo, realtime, push, service };
}

describe("ContactService", () => {
  it("creates, reuses, and binds canonical contact QR codes safely", async () => {
    const { repo, service } = setupContacts();

    await expect(service.getOrCreateMyCode(makeActor())).rejects.toBeInstanceOf(ValidationError);

    const first = await service.getOrCreateMyCode(makeActor({ deviceId: "dev-1" }));
    expect(first.shortId).toBe("CODE001");

    // Same device reuses existing QR
    const again = await service.getOrCreateMyCode(makeActor({ deviceId: "dev-1" }));
    expect(again.shortId).toBe("CODE001");

    // Signing in binds unowned device QR to userId
    const bound = await service.getOrCreateMyCode(
      makeActor({ deviceId: "dev-1", userId: "user-1" }),
    );
    expect(bound.shortId).toBe("CODE001");
    expect(repo.qrCodes[0]?.owner_id).toBe("user-1");

    // Second device signed into same account reuses user's canonical QR
    const secondDevice = await service.getOrCreateMyCode(
      makeActor({ deviceId: "dev-2", userId: "user-1" }),
    );
    expect(secondDevice.shortId).toBe("CODE001");

    // Different user sharing that device gets their own code instead of hijacking user-1's code
    const otherUser = await service.getOrCreateMyCode(
      makeActor({ deviceId: "dev-1", userId: "user-2" }),
    );
    expect(otherUser.shortId).toBe("CODE002");
  });

  it("masks location-pinned note secret & doodle before GPS unlock and cleans up expired notes", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupContacts(nowMs);

    repo.qrCodes.push(
      {
        id: "qr-pinned",
        short_id: "PINNED1",
        kind: "note",
        message: "Secret meetup spot",
        label: "Cafe note",
        doodle_hex: "deadbeef",
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: "user-owner",
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        locked: false,
        lat: 47.37,
        lng: 8.54,
        radius_m: 150,
        location_label: "Lindenhof",
      },
      {
        id: "qr-expired",
        short_id: "EXPIRED1",
        kind: "note",
        message: "Old note",
        label: null,
        doodle_hex: null,
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: null,
        expires_at: new Date(nowMs - 1000).toISOString(),
        locked: false,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
    );

    const visitorRes = await service.resolve(
      makeActor({ deviceId: "dev-visitor" }),
      { shortId: "pinned1" },
    );
    expect(visitorRes.locationLocked).toBe(true);
    expect(visitorRes.mine).toBe(false);
    expect(visitorRes.message).toBeNull();
    expect(visitorRes.doodleHex).toBeNull();
    expect(visitorRes.locationLabel).toBe("Lindenhof");

    // Stale owner device without verified userId cannot bypass account-bound ownership
    const staleDevRes = await service.resolve(
      makeActor({ deviceId: "dev-owner" }),
      { shortId: "PINNED1" },
    );
    expect(staleDevRes.mine).toBe(false);
    expect(staleDevRes.message).toBeNull();

    const ownerRes = await service.resolve(
      makeActor({ deviceId: "dev-owner", userId: "user-owner" }),
      { shortId: "PINNED1" },
    );
    expect(ownerRes.mine).toBe(true);
    expect(ownerRes.locationLocked).toBe(false);
    expect(ownerRes.message).toBe("Secret meetup spot");
    expect(ownerRes.doodleHex).toBe("deadbeef");

    await expect(
      service.resolve(makeActor({ deviceId: "dev-visitor" }), { shortId: "EXPIRED1" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.cleanedUpNotes).toEqual(["qr-expired"]);
  });

  it("handles contact requests, self-request guard, duplicate pending, and mutual auto-accept", async () => {
    const { repo, realtime, push, service } = setupContacts();
    repo.qrCodes.push(
      {
        id: "qr-a",
        short_id: "USERAAA",
        kind: "contact",
        message: "Personal contact code",
        label: null,
        doodle_hex: null,
        owner_device_id: "dev-a",
        owner_anon_token: null,
        owner_id: "user-a",
        expires_at: "2099-01-01T00:00:00.000Z",
        locked: false,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
      {
        id: "qr-b",
        short_id: "USERBBB",
        kind: "contact",
        message: "Personal contact code",
        label: null,
        doodle_hex: null,
        owner_device_id: "dev-b",
        owner_anon_token: null,
        owner_id: "user-b",
        expires_at: "2099-01-01T00:00:00.000Z",
        locked: false,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
    );

    await expect(
      service.sendRequest(makeActor({ deviceId: "dev-a", userId: "user-a" }), {
        shortId: "USERAAA",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // B requests A -> pending + notifications
    const sent = await service.sendRequest(
      makeActor({ deviceId: "dev-b", userId: "user-b" }),
      { shortId: "USERAAA" },
    );
    expect(sent).toEqual({ status: "pending", chatId: null });
    expect(realtime.inboxEvents).toHaveLength(1);
    expect(realtime.inboxEvents[0]?.event.type).toBe("contact_request");
    expect(push.deliveries).toHaveLength(1);

    // Duplicate B -> A returns idempotent pending
    const dup = await service.sendRequest(
      makeActor({ deviceId: "dev-b", userId: "user-b" }),
      { shortId: "USERAAA" },
    );
    expect(dup).toEqual({ status: "pending", chatId: null });
    expect(repo.requests).toHaveLength(1);

    // Reverse request A -> B auto-accepts and opens contact chat
    const mutual = await service.sendRequest(
      makeActor({ deviceId: "dev-a", userId: "user-a" }),
      { shortId: "USERBBB" },
    );
    expect(mutual.status).toBe("connected");
    expect(mutual.chatId).toBeTruthy();
    expect(realtime.inboxEvents[1]?.event.type).toBe("contact_accepted");
    expect(push.deliveries).toHaveLength(2);
  });

  it("enforces respond recipient guard, 409 conflict, accept push, and ignore flow", async () => {
    const { repo, realtime, push, service } = setupContacts();
    const { id: reqId } = await repo.createContactRequest({
      from_device: "dev-from",
      to_device: "dev-to",
      from_user: "user-from",
      to_user: "user-to",
    });

    await expect(
      service.respond(makeActor({ deviceId: "dev-stranger" }), { requestId: reqId, accept: true }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const accepted = await service.respond(
      makeActor({ deviceId: "dev-to", userId: "user-to" }),
      { requestId: reqId, accept: true },
    );
    expect(accepted.status).toBe("connected");
    expect(accepted.chatId).toBeTruthy();
    expect(realtime.inboxEvents[0]?.event.type).toBe("contact_accepted");
    expect(push.deliveries).toHaveLength(1);

    await expect(
      service.respond(makeActor({ deviceId: "dev-to", userId: "user-to" }), {
        requestId: reqId,
        accept: false,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    const { id: req2 } = await repo.createContactRequest({
      from_device: "dev-from",
      to_device: "dev-to",
      from_user: null,
      to_user: null,
    });
    const declined = await service.respond(makeActor({ deviceId: "dev-to" }), {
      requestId: req2,
      accept: false,
    });
    expect(declined).toEqual({ status: "ignored", chatId: null });
  });

  it("prunes stale >30d contact requests and enriches DM/contact request metadata", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupContacts(nowMs);
    const dmReqId = "00000000-0000-4000-8000-000000000001";
    const staleReqId = "00000000-0000-4000-8000-000000000002";

    repo.requests.push(
      {
        id: dmReqId,
        from_device: "dev-sender",
        to_device: "dev-me",
        from_user: "user-sender",
        to_user: "user-me",
        status: "pending",
        created_at: new Date(nowMs - 60_000).toISOString(),
      },
      {
        id: staleReqId,
        from_device: "dev-sender",
        to_device: "dev-me",
        from_user: "user-sender",
        to_user: "user-me",
        status: "pending",
        created_at: new Date(nowMs - STALE_CONTACT_REQUEST_TTL_MS - 1000).toISOString(),
      },
    );

    repo.profiles.set("user-sender", {
      first_name: "Mina",
      age: 26,
      gender: "woman",
      photo_url: "https://example.com/mina.jpg",
      avatar_mode: "photo",
    });
    repo.devices.set("dev-sender", {
      user_id: "user-sender",
      last_seen_at: new Date(nowMs).toISOString(),
      presence: {
        avatarSeed: "seed-mina",
        anonymity: 0.35,
        dmNotes: {
          [dmReqId]: { note: "Coffee later?", at: nowMs, spaceName: "Cafe Gold" },
          [staleReqId]: { note: "Expired note", at: nowMs - STALE_CONTACT_REQUEST_TTL_MS - 1000 },
        },
      },
    });

    const out = await service.listRequests(
      makeActor({ deviceId: "dev-me", userId: "user-me" }),
    );
    expect(out.requests).toHaveLength(1);
    expect(out.requests[0]).toMatchObject({
      id: dmReqId,
      display_name: "Mina",
      age: 26,
      gender: "woman",
      avatar_mode: "photo",
      photo_url: "https://example.com/mina.jpg",
      avatar_seed: "seed-mina",
      anonymity: 0.35,
      note: "Coffee later?",
      space_name: "Cafe Gold",
      kind: "dm",
    });

    // Wait microtask tick for lazy stale cleanup
    await new Promise((r) => setTimeout(r, 0));
    expect(repo.requests.some((r) => r.id === staleReqId)).toBe(false);
    expect(repo.devices.get("dev-sender")?.presence.dmNotes?.[staleReqId]).toBeUndefined();
  });

  it("promotes chat to permanent contact on mutual keep, blocks unauthorized keep/remove, and cleans up expired chat", async () => {
    const nowMs = 1_700_000_000_000;
    const { push, repo, realtime, service } = setupContacts(nowMs);

    repo.chats.push(
      {
        id: "chat-1",
        kind: "note",
        qr_code_id: "qr-1",
        keep_a: false,
        keep_b: false,
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        last_activity_at: new Date(nowMs).toISOString(),
        device_a: "dev-a",
        device_b: "dev-b",
        anon_token_a: null,
        anon_token_b: null,
        participant_a_id: "user-a",
        participant_b_id: null,
      },
      {
        id: "chat-expired",
        kind: "note",
        qr_code_id: "qr-exp",
        keep_a: false,
        keep_b: false,
        expires_at: new Date(nowMs - 1000).toISOString(),
        last_activity_at: new Date(nowMs - 2000).toISOString(),
        device_a: "dev-a",
        device_b: "dev-b",
        anon_token_a: null,
        anon_token_b: null,
        participant_a_id: null,
        participant_b_id: null,
      },
    );

    await expect(
      service.setKeep(makeActor({ deviceId: "dev-stranger" }), { chatId: "chat-1", keep: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      service.setKeep(makeActor({ deviceId: "dev-a" }), { chatId: "chat-expired", keep: true }),
    ).rejects.toBeInstanceOf(ExpiredError);
    expect(repo.cleanedUpChats).toContain("chat-expired");

    const oneSide = await service.setKeep(makeActor({ userId: "user-a" }), {
      chatId: "chat-1",
      keep: true,
    });
    expect(oneSide).toEqual({ my_keep: true, their_keep: false, kind: "note" });

    // Anonymous peer cannot Keep permanently without authenticating
    await expect(
      service.setKeep(makeActor({ deviceId: "dev-b" }), {
        chatId: "chat-1",
        keep: true,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ForbiddenError &&
        err.details?.code === "STEP_UP_VERIFICATION_REQUIRED",
    );

    const mutual = await service.setKeep(
      makeActor({ deviceId: "dev-b", userId: "user-b" }),
      {
        chatId: "chat-1",
        keep: true,
      },
    );
    expect(mutual).toEqual({ my_keep: true, their_keep: true, kind: "contact" });
    expect(repo.chats.find((c) => c.id === "chat-1")?.expires_at).toBeNull();
    expect(realtime.chatStates.some((s) => s.event === "keep_updated")).toBe(true);

    // First remove soft-leaves for user-a without sending a push notification
    const pushCountBeforeRemove = push.deliveries.length;
    const removedA = await service.removeChat(makeActor({ userId: "user-a" }), {
      chatId: "chat-1",
    });
    expect(removedA).toEqual({ ok: true });
    expect(repo.cleanedUpChats).not.toContain("chat-1");
    expect(realtime.chatStates.some((s) => s.event === "chat_left")).toBe(true);
    expect(realtime.chatStates.some((s) => s.event === "chat_removed")).toBe(true);
    expect(push.deliveries).toHaveLength(pushCountBeforeRemove);

    // Remaining peer cannot Keep a chat after the other side left
    await expect(
      service.setKeep(makeActor({ deviceId: "dev-b", userId: "user-b" }), {
        chatId: "chat-1",
        keep: true,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ForbiddenError && err.details?.code === "PEER_LEFT",
    );

    // Reconnecting ignores left contact chats
    expect(
      await repo.findExistingContactChat("dev-a", "dev-b", {
        userX: "user-a",
        userY: "user-b",
      }),
    ).toBeNull();

    // Second remove hard-deletes chat-1
    const removedB = await service.removeChat(
      makeActor({ deviceId: "dev-b", userId: "user-b" }),
      { chatId: "chat-1" },
    );
    expect(removedB).toEqual({ ok: true });
    expect(repo.cleanedUpChats).toContain("chat-1");

    // Idempotent when chat already absent
    await expect(
      service.removeChat(makeActor({ userId: "user-a" }), { chatId: "chat-missing" }),
    ).resolves.toEqual({ ok: true });
  });

  it("denies respond() and hides listRequests() when to_user is set and caller only matches to_device", async () => {
    const { repo, service } = setupContacts();
    const { id: reqId } = await repo.createContactRequest({
      from_device: "dev-from",
      to_device: "dev-shared",
      from_user: "user-from",
      to_user: "user-owner",
    });

    // Signed-out caller sharing dev-shared cannot see or respond to user-owner's request
    const signedOutList = await service.listRequests(makeActor({ deviceId: "dev-shared" }));
    expect(signedOutList.requests).toHaveLength(0);

    await expect(
      service.respond(makeActor({ deviceId: "dev-shared" }), { requestId: reqId, accept: true }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Different authenticated user sharing dev-shared cannot see or respond either
    const otherUserList = await service.listRequests(
      makeActor({ deviceId: "dev-shared", userId: "user-other" }),
    );
    expect(otherUserList.requests).toHaveLength(0);

    await expect(
      service.respond(makeActor({ deviceId: "dev-shared", userId: "user-other" }), {
        requestId: reqId,
        accept: false,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Matching user succeeds
    const ownerList = await service.listRequests(
      makeActor({ deviceId: "dev-shared", userId: "user-owner" }),
    );
    expect(ownerList.requests).toHaveLength(1);
  });

  it("preserves both sides' Keep flags via single-slot atomic updateChatKeep", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupContacts(nowMs);
    repo.chats.push({
      id: "chat-race",
      kind: "note",
      qr_code_id: null,
      keep_a: false,
      keep_b: false,
      expires_at: new Date(nowMs + 3_600_000).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      device_a: "dev-a",
      device_b: "dev-b",
      anon_token_a: null,
      anon_token_b: null,
      participant_a_id: "user-a",
      participant_b_id: "user-b",
    });

    const [resA, resB] = await Promise.all([
      service.setKeep(makeActor({ userId: "user-a" }), { chatId: "chat-race", keep: true }),
      service.setKeep(makeActor({ userId: "user-b" }), { chatId: "chat-race", keep: true }),
    ]);

    expect(resA.my_keep).toBe(true);
    expect(resB.my_keep).toBe(true);
    const finalChat = repo.chats.find((c) => c.id === "chat-race")!;
    expect(finalChat.keep_a).toBe(true);
    expect(finalChat.keep_b).toBe(true);
    expect(finalChat.kind).toBe("contact");
    expect(finalChat.expires_at).toBeNull();
  });

  it("masks note content when claim_limit is reached or note is locked, while keeping existingChatId for active participants", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupContacts(nowMs);

    repo.qrCodes.push(
      {
        id: "qr-claimed",
        short_id: "CLAIM01",
        kind: "note",
        message: "Hidden secret",
        label: "Claimed Note",
        doodle_hex: "deadbeef",
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: "user-owner",
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        locked: false,
        claim_limit: 1,
        claims_used: 1,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
      {
        id: "qr-locked",
        short_id: "LOCK001",
        kind: "note",
        message: "Locked secret",
        label: "Locked Note",
        doodle_hex: "cafebabe",
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: "user-owner",
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        locked: true,
        claim_limit: 3,
        claims_used: 0,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
    );

    repo.chats.push({
      id: "chat-claimed",
      kind: "note",
      qr_code_id: "qr-claimed",
      keep_a: false,
      keep_b: false,
      expires_at: new Date(nowMs + 3_600_000).toISOString(),
      last_activity_at: new Date(nowMs).toISOString(),
      device_a: "dev-owner",
      device_b: "dev-claimer",
      anon_token_a: null,
      anon_token_b: "anon_claimer_1234",
      participant_a_id: "user-owner",
      participant_b_id: null,
      left_a_at: null,
      left_b_at: null,
    });

    const strangerRes = await service.resolve(
      makeActor({ deviceId: "dev-stranger" }),
      { shortId: "claim01" },
    );
    expect(strangerRes.claimLimitReached).toBe(true);
    expect(strangerRes.existingChatId).toBeNull();
    expect(strangerRes.message).toBeNull();
    expect(strangerRes.doodleHex).toBeNull();
    expect(strangerRes.claimLimit).toBe(1);
    expect(strangerRes.claimsUsed).toBe(1);

    const lockedRes = await service.resolve(
      makeActor({ deviceId: "dev-stranger" }),
      { shortId: "LOCK001" },
    );
    expect(lockedRes.locked).toBe(true);
    expect(lockedRes.message).toBeNull();
    expect(lockedRes.doodleHex).toBeNull();

    const claimerRes = await service.resolve(
      makeActor({ deviceId: "dev-claimer" }),
      { shortId: "CLAIM01" },
    );
    expect(claimerRes.existingChatId).toBe("chat-claimed");
    expect(claimerRes.claimLimitReached).toBe(true);
    expect(claimerRes.message).toBe("Hidden secret");

    // Once claimer leaves the chat, resolve no longer returns existingChatId and hides content
    repo.chats[0]!.left_b_at = new Date(nowMs).toISOString();
    const leftClaimerRes = await service.resolve(
      makeActor({ deviceId: "dev-claimer" }),
      { shortId: "CLAIM01" },
    );
    expect(leftClaimerRes.existingChatId).toBeNull();
    expect(leftClaimerRes.claimLimitReached).toBe(true);
    expect(leftClaimerRes.message).toBeNull();
  });

  it("removeChat deletes note qr_codes immediately on 1-to-1 or creator leave, preserving open multi-claim notes on receiver leave", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupContacts(nowMs);

    repo.qrCodes.push(
      {
        id: "qr-single",
        short_id: "SINGL01",
        kind: "note",
        message: "1-on-1",
        label: null,
        doodle_hex: "deadbeef",
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: "user-owner",
        expires_at: new Date(nowMs + 86_400_000).toISOString(),
        locked: false,
        claim_limit: 1,
        claims_used: 1,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
      {
        id: "qr-multi",
        short_id: "MULTI01",
        kind: "note",
        message: "Multi",
        label: null,
        doodle_hex: "cafebabe",
        owner_device_id: "dev-owner",
        owner_anon_token: null,
        owner_id: "user-owner",
        expires_at: new Date(nowMs + 86_400_000).toISOString(),
        locked: false,
        claim_limit: 3,
        claims_used: 1,
        lat: null,
        lng: null,
        radius_m: null,
        location_label: null,
      },
    );

    repo.chats.push(
      {
        id: "chat-single",
        kind: "note",
        qr_code_id: "qr-single",
        keep_a: false,
        keep_b: false,
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        last_activity_at: new Date(nowMs).toISOString(),
        device_a: "dev-owner",
        device_b: "dev-recv",
        anon_token_a: null,
        anon_token_b: "anon_recv_1234",
        participant_a_id: "user-owner",
        participant_b_id: null,
      },
      {
        id: "chat-multi",
        kind: "note",
        qr_code_id: "qr-multi",
        keep_a: false,
        keep_b: false,
        expires_at: new Date(nowMs + 3_600_000).toISOString(),
        last_activity_at: new Date(nowMs).toISOString(),
        device_a: "dev-owner",
        device_b: "dev-recv",
        anon_token_a: null,
        anon_token_b: "anon_recv_1234",
        participant_a_id: "user-owner",
        participant_b_id: null,
      },
    );

    const ownerActor = makeActor({ deviceId: "dev-owner", userId: "user-owner" });
    const recvActor = makeActor({ deviceId: "dev-recv", anonToken: "anon_recv_1234" });

    // 1-to-1 chat removed by receiver -> immediately removes qr-single
    await service.removeChat(recvActor, { chatId: "chat-single" });
    expect(repo.deletedQrCodeIds).toContain("qr-single");
    expect(repo.qrCodes.some((q) => q.id === "qr-single")).toBe(false);

    // Multi-claim chat removed by receiver -> keeps qr-multi for remaining 2 slots
    await service.removeChat(recvActor, { chatId: "chat-multi" });
    expect(repo.deletedQrCodeIds).not.toContain("qr-multi");
    expect(repo.qrCodes.some((q) => q.id === "qr-multi")).toBe(true);

    // Multi-claim chat removed by creator -> immediately removes qr-multi
    await service.removeChat(ownerActor, { chatId: "chat-multi" });
    expect(repo.deletedQrCodeIds).toContain("qr-multi");
    expect(repo.qrCodes.some((q) => q.id === "qr-multi")).toBe(false);
  });
});
