import { describe, expect, it } from "vitest";
import type { EmailMessage, EmailSenderPort } from "../../../kernel/email";
import type { ActorIdentity } from "../../../kernel/context";
import { InMemorySafetyRepository } from "../infra/InMemorySafetyRepository";
import { SafetyService } from "../application/SafetyService";

function makeActor(userId: string, deviceId = `dev-${userId}`): ActorIdentity {
  return {
    userId,
    deviceId,
    anonToken: null,
    requiresRotation: false,
    deviceMismatch: false,
  };
}

describe("SafetyService", () => {
  it("creates peer-blind blocks, freezes chats, lists, and unblocks", async () => {
    const repo = new InMemorySafetyRepository();
    const service = new SafetyService({ repo });

    const alice = makeActor("user-alice", "dev-alice");
    repo.seedTarget("chat", "chat-1", {
      targetKind: "chat",
      sourceChatId: "chat-1",
      targetLabel: "Coffee Chat",
      peerUserId: "user-bob",
      peerDeviceId: "dev-bob",
      messageSnapshot: [
        { id: "m1", sender_slot: "b", body: "Hello", created_at: "2026-12-01T10:00:00Z" },
      ],
    });

    const blockRes = await service.block(alice, {
      targetKind: "chat",
      targetId: "chat-1",
      reason: "harassment",
    });

    expect(blockRes.ok).toBe(true);
    expect(repo.frozenChats.get("chat-1")).toBe("blocked");

    const listed = await service.listBlocks(alice);
    expect(listed.blocks).toHaveLength(1);
    expect(listed.blocks[0]!.target_label).toBe("Coffee Chat");
    expect(await service.isBlockedBetween({ actor: alice, peerUserId: "user-bob" })).toBe(true);

    await service.unblock(alice, { blockId: blockRes.blockId });
    expect((await service.listBlocks(alice)).blocks).toHaveLength(0);
    expect(await service.isBlockedBetween({ actor: alice, peerUserId: "user-bob" })).toBe(false);
  });

  it("deduplicates reporter strikes and auto-suspends on 3 distinct reporters with enforcement email", async () => {
    const repo = new InMemorySafetyRepository();
    const sentEmails: EmailMessage[] = [];
    const emailSender: EmailSenderPort = {
      providerName: "test",
      async send(msg) {
        sentEmails.push(msg);
      },
    };
    const service = new SafetyService({ repo, emailSender });

    repo.seedUser({
      id: "user-bad",
      email: "bad@example.com",
      emailHmac: "hmac-bad",
    });
    repo.seedTarget("peer", "dev-bad", {
      targetKind: "peer",
      sourceChatId: null,
      targetLabel: "Visitor #BAD",
      peerUserId: "user-bad",
      peerDeviceId: "dev-bad",
      messageSnapshot: [],
    });

    // Reporter 1 reports twice — should still count as 1 distinct reporter.
    await service.report(makeActor("r1"), {
      targetKind: "peer",
      targetId: "dev-bad",
      reason: "spam",
    });
    await service.report(makeActor("r1"), {
      targetKind: "peer",
      targetId: "dev-bad",
      reason: "harassment",
    });
    expect(repo.users.get("user-bad")!.strikeCount).toBe(1);
    expect(repo.users.get("user-bad")!.bannedAt).toBeNull();

    // Reporter 2
    await service.report(makeActor("r2"), {
      targetKind: "peer",
      targetId: "dev-bad",
      reason: "spam",
    });
    expect(repo.users.get("user-bad")!.strikeCount).toBe(2);
    expect(repo.users.get("user-bad")!.bannedAt).toBeNull();
    expect(sentEmails).toHaveLength(0);

    // Reporter 3 -> triggers suspension, banned_email_hashes insert, session purge, and email
    await service.report(makeActor("r3"), {
      targetKind: "peer",
      targetId: "dev-bad",
      reason: "harassment",
      note: "Unwanted messages",
    });

    const targetUser = repo.users.get("user-bad")!;
    expect(targetUser.strikeCount).toBe(3);
    expect(targetUser.bannedAt).not.toBeNull();
    expect(targetUser.sessionsDeleted).toBe(true);
    expect(repo.bannedEmailHashes.has("hmac-bad")).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.to).toBe("bad@example.com");
  });
});
