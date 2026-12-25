import { describe, expect, it } from "vitest";
import {
  ConflictError,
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
  IdentityService,
  InMemoryDeviceCryptoAdapter,
  InMemoryIdentityRepository,
  STALE_DEVICE_AGE_MS,
  selectDevicesToRetire,
} from "../index";

function setupIdentity(nowMs = 1_700_000_000_000) {
  const repo = new InMemoryIdentityRepository();
  const crypto = new InMemoryDeviceCryptoAdapter();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: () => nowMs,
  });
  const service = new IdentityService({
    repo,
    crypto,
    notifications,
    now: () => nowMs,
  });
  return { repo, crypto, realtime, service };
}

describe("IdentityService & IdentityPolicy", () => {
  it("enforces strict ownership boundary for email-owned devices", async () => {
    const { repo, service } = setupIdentity();
    repo.seedDevice({
      id: "dev-owned",
      user_id: "user-1",
      legacy_anon_token: "anon-secret-1234567890",
      revoked_at: null,
    });

    // Signed-out caller with no auth header on an email-owned device cookie -> deny + rotate
    const signedOut = await service.resolve({
      sessionToken: "sess:dev-owned",
      authUserId: null,
      hasAuthHeader: false,
      legacyAnonToken: "anon-secret-1234567890",
    });
    expect(signedOut).toEqual({
      deviceId: null,
      userId: null,
      anonToken: null,
      requiresRotation: true,
      deviceMismatch: true,
    });

    // Different authenticated user -> deny + rotate
    const otherUser = await service.resolve({
      sessionToken: "sess:dev-owned",
      authUserId: "user-2",
      hasAuthHeader: true,
    });
    expect(otherUser.deviceMismatch).toBe(true);
    expect(otherUser.requiresRotation).toBe(true);
    expect(otherUser.anonToken).toBeNull();

    // Matching user succeeds
    const owner = await service.resolve({
      sessionToken: "sess:dev-owned",
      authUserId: "user-1",
      hasAuthHeader: true,
    });
    expect(owner.deviceId).toBe("dev-owned");
    expect(owner.deviceMismatch).toBe(false);
  });

  it("prevents challenge replay, expired challenges, and bad signatures during verify", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, crypto, service } = setupIdentity(nowMs);

    const reg = await service.register({
      publicKeyJwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
      legacyAnonToken: "anon-token-1234567890",
    });

    // Invalid signature rejected after consuming nonce
    crypto.validSignatures = false;
    await expect(
      service.verify({
        deviceId: reg.deviceId,
        nonce: reg.nonce,
        signature: "sig-bad-1234567890123456",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Replay of already-consumed nonce fails
    crypto.validSignatures = true;
    await expect(
      service.verify({
        deviceId: reg.deviceId,
        nonce: reg.nonce,
        signature: "sig-ok-1234567890123456",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Fresh challenge succeeds and mints session token
    const ch = await service.challenge({ deviceId: reg.deviceId });
    expect(ch.unknown).toBe(false);
    const verified = await service.verify({
      deviceId: reg.deviceId,
      nonce: ch.nonce!,
      signature: "sig-ok-1234567890123456",
    });
    expect(verified.deviceId).toBe(reg.deviceId);
    expect(verified.sessionToken).toBe(`sess:${reg.deviceId}`);

    // Expired challenge fails and cleans up
    repo.challenges.set("expired-nonce-12345678", {
      nonce: "expired-nonce-12345678",
      device_id: reg.deviceId,
      expires_at: new Date(nowMs - 5000).toISOString(),
      used_at: null,
    });
    await expect(
      service.verify({
        deviceId: reg.deviceId,
        nonce: "expired-nonce-12345678",
        signature: "sig-ok-1234567890123456",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(repo.challenges.has("expired-nonce-12345678")).toBe(false);
  });

  it("retains up to 5 active devices (<30d) and migrates stale or excess devices on bind", async () => {
    const nowMs = 1_700_000_000_000;
    const { activeKeptIds, staleOrExcessIds } = selectDevicesToRetire(
      [
        { id: "d-cur", last_seen_at: new Date(nowMs).toISOString() },
        { id: "d-2", last_seen_at: new Date(nowMs - 1000).toISOString() },
        { id: "d-3", last_seen_at: new Date(nowMs - 2000).toISOString() },
        { id: "d-4", last_seen_at: new Date(nowMs - 3000).toISOString() },
        { id: "d-5", last_seen_at: new Date(nowMs - 4000).toISOString() },
        { id: "d-excess", last_seen_at: new Date(nowMs - 5000).toISOString() },
        {
          id: "d-stale",
          last_seen_at: new Date(nowMs - STALE_DEVICE_AGE_MS - 1000).toISOString(),
        },
      ],
      "d-cur",
      nowMs,
    );

    expect(activeKeptIds).toEqual(["d-cur", "d-2", "d-3", "d-4", "d-5"]);
    expect(staleOrExcessIds).toEqual(["d-excess", "d-stale"]);

    const { repo, service } = setupIdentity(nowMs);
    repo.seedDevice({
      id: "d-other-user",
      user_id: "user-other",
      legacy_anon_token: "anon-1",
      revoked_at: null,
    });

    await expect(
      service.bindDeviceToAccount({
        userId: "user-1",
        identity: {
          deviceId: "d-other-user",
          userId: "user-1",
          anonToken: null,
          requiresRotation: false,
          deviceMismatch: false,
        },
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("handles logoutSession, anonymous-only device delete, and account_deleted broadcast", async () => {
    const nowMs = 1_700_000_000_000;
    const { repo, realtime, service } = setupIdentity(nowMs);

    repo.seedDevice({
      id: "dev-sole",
      user_id: "user-1",
      legacy_anon_token: "anon-1",
      revoked_at: null,
      last_seen_at: new Date(nowMs).toISOString(),
    });

    // Sole device logout preserves device row (does not migrate/delete)
    await service.logoutSession({ sessionToken: "sess:dev-sole", authUserId: "user-1" });
    expect(repo.detachedDeviceIds).toContain("dev-sole");
    expect(repo.migratedCalls).toHaveLength(0);

    // Add second active device; logout migrates first into sibling
    repo.seedDevice({
      id: "dev-sibling",
      user_id: "user-1",
      legacy_anon_token: "anon-2",
      revoked_at: null,
      last_seen_at: new Date(nowMs - 1000).toISOString(),
    });
    await service.logoutSession({ sessionToken: "sess:dev-sole", authUserId: "user-1" });
    expect(repo.migratedCalls).toHaveLength(1);
    expect(repo.migratedCalls[0]!.targetDeviceId).toBe("dev-sibling");

    // Signed-in caller cannot call anonymous device delete
    await expect(
      service.deleteAnonymousDevice({
        identity: {
          deviceId: "dev-sibling",
          userId: "user-1",
          anonToken: null,
          requiresRotation: false,
          deviceMismatch: false,
        },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Account delete notifies sibling devices + user inbox
    repo.seedDevice({
      id: "dev-third",
      user_id: "user-1",
      legacy_anon_token: "anon-3",
      revoked_at: null,
      last_seen_at: new Date(nowMs - 2000).toISOString(),
    });
    const delRes = await service.deleteAccount({
      userId: "user-1",
      identity: {
        deviceId: "dev-sibling",
        userId: "user-1",
        anonToken: null,
        requiresRotation: false,
        deviceMismatch: false,
      },
    });
    expect(delRes.ok).toBe(true);
    await Promise.resolve();
    expect(realtime.inboxEvents).toHaveLength(1);
    expect(realtime.inboxEvents[0]!.event.type).toBe("account_deleted");
    expect(realtime.inboxEvents[0]!.deviceIds).toEqual(["dev-third"]);
  });

  it("enforces require(), verify(), and deleteAnonymousDevice() ownership guards", async () => {
    const { repo, service } = setupIdentity();
    repo.seedDevice({
      id: "dev-owned",
      user_id: "user-1",
      legacy_anon_token: "anon-secret-1234567890",
      revoked_at: null,
      public_key_jwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
    });

    // Signed out on email-owned device -> ConflictError with requiresRotation
    await expect(
      service.require({
        sessionToken: "sess:dev-owned",
        authUserId: null,
        hasAuthHeader: false,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    // Expired/invalid Bearer header on email-owned device -> UnauthorizedError (preserves keys)
    await expect(
      service.require({
        sessionToken: "sess:dev-owned",
        authUserId: null,
        hasAuthHeader: true,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    // Unauthenticated or mismatched verify() on email-owned device -> ForbiddenError
    const ch1 = await service.challenge({ deviceId: "dev-owned" });
    await expect(
      service.verify({
        deviceId: "dev-owned",
        nonce: ch1.nonce!,
        signature: "sig-ok-1234567890123456",
        authUserId: null,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const ch2 = await service.challenge({ deviceId: "dev-owned" });
    await expect(
      service.verify({
        deviceId: "dev-owned",
        nonce: ch2.nonce!,
        signature: "sig-ok-1234567890123456",
        authUserId: "user-2",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const ch3 = await service.challenge({ deviceId: "dev-owned" });
    const okVerify = await service.verify({
      deviceId: "dev-owned",
      nonce: ch3.nonce!,
      signature: "sig-ok-1234567890123456",
      authUserId: "user-1",
    });
    expect(okVerify.userId).toBe("user-1");

    // deleteAnonymousDevice rejects deviceMismatch / requiresRotation
    await expect(
      service.deleteAnonymousDevice({
        identity: {
          deviceId: null,
          userId: null,
          anonToken: null,
          requiresRotation: true,
          deviceMismatch: true,
        },
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("ignores client-supplied legacyAnonToken on register() and notifies peers on deleteAccount()", async () => {
    const { repo, realtime, service } = setupIdentity();
    const reg = await service.register({
      publicKeyJwk: { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43) },
      legacyAnonToken: "attacker-supplied-token-12345678",
    });
    const created = await repo.findDeviceById(reg.deviceId);
    expect(created?.legacy_anon_token).toBeTruthy();
    expect(created?.legacy_anon_token).not.toBe("attacker-supplied-token-12345678");

    repo.seedDevice({
      id: "dev-main",
      user_id: "user-del",
      legacy_anon_token: "anon-del",
      revoked_at: null,
    });
    repo.deletedChatTargets.push({
      chatId: "chat-peer-1",
      deviceIds: ["dev-peer"],
      userIds: ["user-peer"],
    });

    await service.deleteAccount({
      userId: "user-del",
      identity: {
        deviceId: "dev-main",
        userId: "user-del",
        anonToken: null,
        requiresRotation: false,
        deviceMismatch: false,
      },
    });

    expect(realtime.chatStates.some((s) => s.chatId === "chat-peer-1" && s.event === "chat_removed")).toBe(true);
    expect(realtime.inboxEvents.some((e) => e.event.type === "chat_removed")).toBe(true);
    expect(realtime.inboxEvents.some((e) => e.event.type === "account_deleted")).toBe(true);
  });

  it("updates user lastActive on bindDeviceToAccount and resolve() with or without a device cookie", async () => {
    const nowMs = 1_700_000_000_000;
    const nowIso = new Date(nowMs).toISOString();
    const { repo, service } = setupIdentity(nowMs);

    // Resolve without a device cookie still records user activity
    await service.resolve({
      sessionToken: null,
      authUserId: "user-no-cookie",
      hasAuthHeader: true,
    });
    expect(repo.userLastActive.get("user-no-cookie")).toBe(nowIso);

    // Bind device immediately stamps user activity
    repo.seedDevice({
      id: "dev-bind",
      user_id: null,
      legacy_anon_token: "anon-bind",
      revoked_at: null,
    });
    await service.bindDeviceToAccount({
      userId: "user-bound",
      identity: {
        deviceId: "dev-bind",
        userId: "user-bound",
        anonToken: "anon-bind",
        requiresRotation: false,
        deviceMismatch: false,
      },
    });
    expect(repo.userLastActive.get("user-bound")).toBe(nowIso);

    // Resolve with bound device updates user activity independently of device window
    repo.userLastActive.delete("user-bound");
    await service.resolve({
      sessionToken: "sess:dev-bind",
      authUserId: "user-bound",
      hasAuthHeader: true,
    });
    expect(repo.userLastActive.get("user-bound")).toBe(nowIso);
  });
});
