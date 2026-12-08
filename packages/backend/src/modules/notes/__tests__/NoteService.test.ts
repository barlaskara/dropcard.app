import { describe, expect, it } from "vitest";
import { bytesToHex, packBitmap } from "@dropnote/vision-core";
import type { ActorIdentity } from "../../../kernel/context";
import {
  ConflictError,
  ExpiredError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "../../../kernel/errors";
import {
  InMemoryPushChannelAdapter,
  InMemoryRealtimeAdapter,
  NotificationService,
} from "../../notifications";
import {
  InMemoryNoteRepository,
  NOTE_JOINED_CHAT_TTL_MS,
  NOTE_UNCLAIMED_TTL_MS,
  NoteService,
} from "../index";

function makePatternHex(seed = 1): string {
  const bitmap = new Uint8Array(64 * 64);
  for (let y = 10; y < 54; y++) {
    for (let x = 10; x < 54; x++) {
      if ((x * seed + y * 3) % 7 === 0 || (seed === 1 && y === 30 && x > 14 && x < 50)) {
        bitmap[y * 64 + x] = 1;
      }
    }
  }
  return bytesToHex(packBitmap(bitmap, 64));
}

function makeSparseHex(): string {
  return "0".repeat(1024);
}

function makeActor(overrides: Partial<ActorIdentity> & { anonToken: string }): ActorIdentity & {
  anonToken: string;
} {
  return {
    deviceId: "dev-a",
    userId: null,
    requiresRotation: false,
    deviceMismatch: false,
    ...overrides,
  };
}

function setupNotes(nowOrFn: number | (() => number) = 1_700_000_000_000) {
  const getNow = typeof nowOrFn === "function" ? nowOrFn : () => nowOrFn;
  const repo = new InMemoryNoteRepository();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: getNow,
  });
  let seq = 100001;
  const service = new NoteService({
    repo,
    notifications,
    now: getNow,
    generateShortId: () => String(seq++),
  });
  return { repo, realtime, push, service };
}

describe("NoteService", () => {
  it("creates notes, enforces Dropper auth & text-only links, and rejects duplicates without leaking IDs", async () => {
    const { repo, service } = setupNotes();
    const anonCreator = makeActor({ anonToken: "anon_owner_1234567890" });
    await expect(
      service.create({ message: "Unauthed note", claimLimit: 1 }, anonCreator),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof UnauthorizedError && err.details?.code === "ACCOUNT_REQUIRED",
    );

    const actor = makeActor({ userId: "user-owner", anonToken: "anon_owner_1234567890" });
    await expect(
      service.create({ message: "Check out https://evil.test", claimLimit: 1 }, actor),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof ValidationError && err.details?.code === "LINK_NOT_ALLOWED",
    );

    await expect(
      service.create(
        {
          message: "Hello",
          claimLimit: 1,
          doodleHex: makeSparseHex(),
        },
        actor,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const doodleHex = makePatternHex(1);
    const created = await service.create(
      {
        message: "Secret coffee note",
        claimLimit: 2,
        doodleHex,
      },
      actor,
    );

    expect(created.short_id).toBe("100001");
    expect(created.chatId).toBeTruthy();
    expect(repo.messages[0]?.body).toBe("Secret coffee note");
    expect(Date.parse(created.expires_at)).toBe(1_700_000_000_000 + NOTE_UNCLAIMED_TTL_MS);
    expect(repo.chats.get(created.chatId!)?.expires_at).toBeNull();

    await expect(
      service.create(
        {
          message: "Duplicate attempt",
          claimLimit: 1,
          doodleHex,
        },
        actor,
      ),
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof ConflictError && !err.message.includes("100001");
    });
  });

  it("matches geo-pinned doodles without leaking shortId or real title before GPS unlock", async () => {
    const { service } = setupNotes();
    const actor = makeActor({ userId: "user-owner", anonToken: "anon_owner_1234567890" });
    const doodleHex = makePatternHex(1);

    await service.create(
      {
        message: "Meet at fountain",
        claimLimit: 1,
        label: "Fountain Secret",
        doodleHex,
        lat: 47.372,
        lng: 8.541,
        radiusM: 200,
        locationLabel: "Lindenhof",
      },
      actor,
    );

    const noGps = await service.match({ queryHex: doodleHex });
    expect(noGps.matched).toBe(true);
    expect(noGps.status).toBe("location_required");
    if (noGps.matched && noGps.status === "location_required") {
      expect(noGps.title).toBe("Location-Pinned Note");
      expect("shortId" in noGps).toBe(false);
    }

    const farAway = await service.match({
      queryHex: doodleHex,
      lat: 47.4,
      lng: 8.6,
    });
    expect(farAway.matched).toBe(true);
    expect(farAway.status).toBe("out_of_range");
    if (farAway.matched && farAway.status === "out_of_range") {
      expect(farAway.title).toBe("Location-Pinned Note");
      expect("shortId" in farAway).toBe(false);
    }

    const nearby = await service.match({
      queryHex: doodleHex,
      lat: 47.3722,
      lng: 8.5412,
    });
    expect(nearby.matched).toBe(true);
    expect(nearby.status).toBe("unlocked");
    if (nearby.matched && nearby.status === "unlocked") {
      expect(nearby.shortId).toBe("100001");
      expect(nearby.title).toBe("Fountain Secret");
      expect(nearby.message).toBe("Meet at fountain");
    }
  });

  it("handles claim invariants, geo-gating, notification fan-out, and claim_limit", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, realtime, push, service } = setupNotes(nowMs);
    const owner = makeActor({
      deviceId: "dev-owner",
      userId: "user-owner",
      anonToken: "anon_owner_1234567890",
    });
    const guest1 = makeActor({ deviceId: "dev-guest-1", anonToken: "anon_guest1_123456789" });
    const guest2 = makeActor({ deviceId: "dev-guest-2", anonToken: "anon_guest2_123456789" });

    const created = await service.create(
      {
        message: "Opener",
        claimLimit: 1,
        lat: 47.372,
        lng: 8.541,
        radiusM: 100,
        locationLabel: "Lindenhof",
      },
      owner,
    );

    // Non-owner without GPS is rejected
    await expect(
      service.claim({ shortId: created.short_id }, guest1),
    ).rejects.toBeInstanceOf(ValidationError);

    // Non-owner out of range is rejected
    await expect(
      service.claim({ shortId: created.short_id, lat: 47.4, lng: 8.6 }, guest1),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Non-owner inside range claims the pending chat & notifies owner
    const claimed = await service.claim(
      { shortId: created.short_id, lat: 47.372, lng: 8.541 },
      guest1,
    );
    expect(claimed).toEqual({ chatId: created.chatId, role: "b" });
    await Promise.resolve();
    expect(realtime.chatStates).toHaveLength(1);
    expect(realtime.inboxEvents).toHaveLength(1);
    expect(push.deliveries).toHaveLength(1);

    // Re-claiming by same guest returns existing slot idempotently
    const reclaimed = await service.claim(
      { shortId: created.short_id, lat: 47.372, lng: 8.541 },
      guest1,
    );
    expect(reclaimed).toEqual({ chatId: created.chatId, role: "b" });

    // Second guest hits claim_limit = 1
    await expect(
      service.claim({ shortId: created.short_id, lat: 47.372, lng: 8.541 }, guest2),
    ).rejects.toBeInstanceOf(ConflictError);

    // Expired note triggers cleanup + ExpiredError
    repo.notes.get(created.id)!.expires_at = new Date(nowMs - 1000).toISOString();
    await expect(
      service.claim({ shortId: created.short_id, lat: 47.372, lng: 8.541 }, guest2),
    ).rejects.toBeInstanceOf(ExpiredError);
    expect(repo.cleanedUpNoteIds).toContain(created.id);
  });

  it("enforces strict userId ownership when editing bound notes", async () => {
    const { repo, service } = setupNotes();
    const boundOwner = makeActor({
      deviceId: "dev-owner",
      userId: "user-1",
      anonToken: "anon_owner_1234567890",
    });

    const created = await service.create(
      {
        message: "Original note",
        claimLimit: 1,
      },
      boundOwner,
    );

    // Stale anonToken without signed-in userId cannot edit a note
    const spoofingAnon = makeActor({
      deviceId: "dev-owner",
      userId: null,
      anonToken: "anon_owner_1234567890",
    });
    await expect(
      service.update({ shortId: created.short_id, message: "Hacked" }, spoofingAnon),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    // Different signed-in user cannot edit
    const otherUser = makeActor({
      deviceId: "dev-other",
      userId: "user-2",
      anonToken: "anon_other_1234567890",
    });
    await expect(
      service.update({ chatId: created.chatId!, message: "Hacked" }, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Real owner updates note and active chat opening message
    const updated = await service.update(
      { shortId: created.short_id, message: "Updated note" },
      boundOwner,
    );
    expect(updated).toEqual({
      success: true,
      message: "Updated note",
      shortId: created.short_id,
    });
    expect(repo.notes.get(created.id)?.message).toBe("Updated note");
    expect(repo.messages[0]?.body).toBe("Updated note");
  });

  it("prevents concurrent claim overwrite on pending slot B and sets bound_at on multi-claim chats", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupNotes(nowMs);
    const owner = makeActor({
      deviceId: "dev-owner",
      userId: "user-owner",
      anonToken: "anon_owner_1234567890",
    });
    const guest1 = makeActor({
      deviceId: "dev-g1",
      userId: "user-g1",
      anonToken: "anon_g1_1234567890",
    });
    const guest2 = makeActor({
      deviceId: "dev-g2",
      userId: "user-g2",
      anonToken: "anon_g2_1234567890",
    });

    const single = await service.create(
      { message: "Single use", claimLimit: 1 },
      owner,
    );

    // Simulate race: another scanner already bound slot B directly in repo
    const joinedExpIso = new Date(nowMs + NOTE_JOINED_CHAT_TTL_MS).toISOString();
    const nowIso = new Date(nowMs).toISOString();
    await repo.bindPendingChatParticipant({
      chatId: single.chatId!,
      anonToken: guest1.anonToken,
      deviceId: guest1.deviceId,
      userId: guest1.userId,
      boundAtIso: nowIso,
      expiresAtIso: joinedExpIso,
      lastActivityAtIso: nowIso,
    });
    expect(
      await repo.bindPendingChatParticipant({
        chatId: single.chatId!,
        anonToken: guest2.anonToken,
        deviceId: guest2.deviceId,
        userId: guest2.userId,
        expiresAtIso: joinedExpIso,
        lastActivityAtIso: nowIso,
      }),
    ).toBe(false);

    await expect(
      service.claim({ shortId: single.short_id }, guest2),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.chats.get(single.chatId!)?.participant_b_id).toBe("user-g1");

    // Multi-claim note sets bound_at on 2nd signed-in claimer
    const multi = await service.create(
      { message: "Multi use", claimLimit: 2 },
      owner,
    );
    await service.claim({ shortId: multi.short_id }, guest1);
    const second = await service.claim({ shortId: multi.short_id }, guest2);
    expect(repo.chats.get(second.chatId)?.bound_at).toBeTruthy();
  });

  it("reports already_claimed to strangers without leaking secrets, while returning existingChatId to participants", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, service } = setupNotes(nowMs);
    const owner = makeActor({
      deviceId: "dev-owner",
      userId: "user-owner",
      anonToken: "anon_owner_1234567890",
    });
    const receiver = makeActor({
      deviceId: "dev-receiver",
      anonToken: "anon_recv_1234567890",
    });
    const stranger = makeActor({
      deviceId: "dev-stranger",
      anonToken: "anon_strg_1234567890",
    });

    const doodleHex = makePatternHex(2);
    const created = await service.create(
      {
        message: "Private cafe opener",
        label: "Corner Table",
        claimLimit: 1,
        doodleHex,
        lat: 47.372,
        lng: 8.541,
        radiusM: 200,
        locationLabel: "Cafe",
      },
      owner,
    );

    const claimed = await service.claim(
      { shortId: created.short_id, lat: 47.372, lng: 8.541 },
      receiver,
    );
    expect(claimed.chatId).toBe(created.chatId);

    // Stranger scanning claimed DropCode gets already_claimed with zero secret/shortId/title leak
    const strangerMatch = await service.match({ queryHex: doodleHex }, stranger);
    expect(strangerMatch.matched).toBe(true);
    expect(strangerMatch.status).toBe("already_claimed");
    if (strangerMatch.matched && strangerMatch.status === "already_claimed") {
      expect(strangerMatch.claimLimit).toBe(1);
      expect(strangerMatch.claimsUsed).toBe(1);
      expect("shortId" in strangerMatch).toBe(false);
      expect("title" in strangerMatch).toBe(false);
      expect("message" in strangerMatch).toBe(false);
    }

    // Existing receiver re-scanning gets unlocked + existingChatId even without re-checking GPS
    const receiverMatch = await service.match({ queryHex: doodleHex }, receiver);
    expect(receiverMatch.matched).toBe(true);
    expect(receiverMatch.status).toBe("unlocked");
    if (receiverMatch.matched && receiverMatch.status === "unlocked") {
      expect(receiverMatch.existingChatId).toBe(created.chatId);
      expect(receiverMatch.claimLimitReached).toBe(true);
      expect(receiverMatch.mine).toBe(false);
    }

    // Creator scanning own claimed DropCode gets unlocked + existingChatId + mine=true without GPS
    const ownerMatch = await service.match({ queryHex: doodleHex }, owner);
    expect(ownerMatch.matched).toBe(true);
    expect(ownerMatch.status).toBe("unlocked");
    if (ownerMatch.matched && ownerMatch.status === "unlocked") {
      expect(ownerMatch.existingChatId).toBe(created.chatId);
      expect(ownerMatch.claimLimitReached).toBe(true);
      expect(ownerMatch.mine).toBe(true);
    }

    // After receiver leaves the chat, re-scanning treats them as already_claimed & claim throws ConflictError
    repo.chats.get(created.chatId!)!.left_b_at = new Date(nowMs).toISOString();
    const afterLeaveMatch = await service.match({ queryHex: doodleHex }, receiver);
    expect(afterLeaveMatch.status).toBe("already_claimed");
    await expect(
      service.claim({ shortId: created.short_id, lat: 47.372, lng: 8.541 }, receiver),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("starts 48h chat timer only on join, extends Day-6 QR expiry, and isolates multi-claim timers", async () => {
    let currentNow = 1_700_000_000_000;
    const { repo, realtime, service } = setupNotes(() => currentNow);
    const owner = makeActor({
      deviceId: "dev-owner",
      userId: "user-owner",
      anonToken: "anon_owner_1234567890",
    });
    const scanner1 = makeActor({
      deviceId: "dev-s1",
      userId: "user-s1",
      anonToken: "anon_s1_1234567890",
    });
    const scanner2 = makeActor({
      deviceId: "dev-s2",
      userId: "user-s2",
      anonToken: "anon_s2_1234567890",
    });

    // Day 0: creator drops note (7d unclaimed QR expiry, pending chat has expires_at = null)
    const created = await service.create({ message: "Coffee hello", claimLimit: 1 }, owner);
    const pendingChat = repo.chats.get(created.chatId!)!;
    expect(pendingChat.expires_at).toBeNull();
    expect(Date.parse(created.expires_at)).toBe(currentNow + NOTE_UNCLAIMED_TTL_MS);

    // Day 3: scanner1 claims -> chat gets fresh 48h timer from join time + broadcast payload includes expires_at
    currentNow += 3 * 24 * 3600 * 1000;
    const joinMs = currentNow;
    const expectedJoinedExpiryIso = new Date(joinMs + NOTE_JOINED_CHAT_TTL_MS).toISOString();
    await service.claim({ shortId: created.short_id }, scanner1);
    expect(repo.chats.get(created.chatId!)?.expires_at).toBe(expectedJoinedExpiryIso);
    expect(realtime.chatStates.at(-1)?.payload).toMatchObject({
      chatId: created.chatId,
      waiting_for_join: false,
      expires_at: expectedJoinedExpiryIso,
    });

    // Day 6: multi-claim note scanned near end of 7d window extends qr_codes.expires_at to Day 8 (join + 48h)
    const t0 = 1_700_000_000_000;
    currentNow = t0;
    const multi = await service.create({ message: "Multi note", claimLimit: 2 }, owner);
    expect(repo.chats.get(multi.chatId!)?.expires_at).toBeNull();

    currentNow = t0 + 6 * 24 * 3600 * 1000;
    const firstClaim = await service.claim({ shortId: multi.short_id }, scanner1);
    const firstExpectedExpiry = new Date(currentNow + NOTE_JOINED_CHAT_TTL_MS).toISOString();
    expect(repo.chats.get(firstClaim.chatId)?.expires_at).toBe(firstExpectedExpiry);
    expect(repo.notes.get(multi.id)?.expires_at).toBe(firstExpectedExpiry);

    // 12 hours later: second scanner gets an independent 48h timer & QR extends further
    currentNow += 12 * 3600 * 1000;
    const secondClaim = await service.claim({ shortId: multi.short_id }, scanner2);
    const secondExpectedExpiry = new Date(currentNow + NOTE_JOINED_CHAT_TTL_MS).toISOString();
    expect(secondClaim.chatId).not.toBe(firstClaim.chatId);
    expect(repo.chats.get(secondClaim.chatId)?.expires_at).toBe(secondExpectedExpiry);
    expect(repo.chats.get(firstClaim.chatId)?.expires_at).toBe(firstExpectedExpiry);
    expect(repo.notes.get(multi.id)?.expires_at).toBe(secondExpectedExpiry);
  });
});
