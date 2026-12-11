import type { SafetyTargetKind, UserBlockSummaryDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import type {
  CreateAbuseReportInput,
  CreateBlockRecordInput,
  ResolvedSafetyTarget,
  SafetyRepository,
} from "../ports/SafetyRepository";

export interface InMemoryBlockRow {
  id: string;
  blockerUserId: string | null;
  blockerDeviceId: string | null;
  blockedUserId: string | null;
  blockedDeviceId: string | null;
  sourceKind: SafetyTargetKind;
  sourceChatId: string | null;
  targetLabel: string;
  reason: string | null;
  createdAt: string;
}

export interface InMemoryReportRow extends CreateAbuseReportInput {
  id: string;
  createdAt: string;
}

export interface InMemorySafetyUser {
  id: string;
  email: string | null;
  emailHmac: string | null;
  strikeCount: number;
  bannedAt: string | null;
  banReason: string | null;
  sessionsDeleted: boolean;
}

export class InMemorySafetyRepository implements SafetyRepository {
  public readonly targets = new Map<string, ResolvedSafetyTarget>();
  public readonly blocks: InMemoryBlockRow[] = [];
  public readonly reports: InMemoryReportRow[] = [];
  public readonly frozenChats = new Map<string, string>();
  public readonly users = new Map<string, InMemorySafetyUser>();
  public readonly bannedEmailHashes = new Set<string>();
  private seq = 0;

  private nextUuid(): string {
    this.seq += 1;
    const hex = this.seq.toString(16).padStart(12, "0");
    return `00000000-0000-4000-8000-${hex}`;
  }

  seedTarget(kind: SafetyTargetKind, targetId: string, resolved: ResolvedSafetyTarget): void {
    this.targets.set(`${kind}:${targetId}`, resolved);
  }

  seedUser(user: Partial<InMemorySafetyUser> & { id: string }): void {
    this.users.set(user.id, {
      id: user.id,
      email: user.email ?? null,
      emailHmac: user.emailHmac ?? null,
      strikeCount: user.strikeCount ?? 0,
      bannedAt: user.bannedAt ?? null,
      banReason: user.banReason ?? null,
      sessionsDeleted: user.sessionsDeleted ?? false,
    });
  }

  async resolveTargetForActor(input: {
    actor: ActorIdentity;
    anonToken?: string | null;
    targetKind: SafetyTargetKind;
    targetId: string;
  }): Promise<ResolvedSafetyTarget | null> {
    return this.targets.get(`${input.targetKind}:${input.targetId}`) ?? null;
  }

  async createBlock(input: CreateBlockRecordInput): Promise<{ id: string }> {
    const existing = this.blocks.find((b) => {
      const sameBlocker =
        (input.blockerUserId && b.blockerUserId === input.blockerUserId) ||
        (input.blockerDeviceId && b.blockerDeviceId === input.blockerDeviceId);
      const sameBlocked =
        (input.blockedUserId && b.blockedUserId === input.blockedUserId) ||
        (input.blockedDeviceId && b.blockedDeviceId === input.blockedDeviceId);
      return Boolean(sameBlocker && sameBlocked);
    });
    if (existing) return { id: existing.id };

    const id = this.nextUuid();
    this.blocks.push({
      id,
      blockerUserId: input.blockerUserId,
      blockerDeviceId: input.blockerDeviceId,
      blockedUserId: input.blockedUserId,
      blockedDeviceId: input.blockedDeviceId,
      sourceKind: input.sourceKind,
      sourceChatId: input.sourceChatId,
      targetLabel: input.targetLabel,
      reason: input.reason,
      createdAt: new Date().toISOString(),
    });
    return { id };
  }

  async listBlocks(actor: ActorIdentity): Promise<UserBlockSummaryDto[]> {
    return this.blocks
      .filter(
        (b) =>
          (actor.userId && b.blockerUserId === actor.userId) ||
          (actor.deviceId && b.blockerDeviceId === actor.deviceId),
      )
      .map((b) => ({
        id: b.id,
        source_kind: b.sourceKind,
        target_label: b.targetLabel,
        reason: b.reason,
        created_at: b.createdAt,
      }));
  }

  async deleteBlock(input: { blockId: string; actor: ActorIdentity }): Promise<boolean> {
    const idx = this.blocks.findIndex(
      (b) =>
        b.id === input.blockId &&
        ((input.actor.userId && b.blockerUserId === input.actor.userId) ||
          (input.actor.deviceId && b.blockerDeviceId === input.actor.deviceId)),
    );
    if (idx === -1) return false;
    this.blocks.splice(idx, 1);
    return true;
  }

  async isBlockedBetween(input: {
    actor: ActorIdentity;
    peerUserId?: string | null;
    peerDeviceId?: string | null;
  }): Promise<boolean> {
    const peers = await this.getBlockedPeers(input.actor);
    if (input.peerUserId && peers.userIds.includes(input.peerUserId)) return true;
    if (input.peerDeviceId && peers.deviceIds.includes(input.peerDeviceId)) return true;
    return false;
  }

  async getBlockedPeers(actor: ActorIdentity): Promise<{ userIds: string[]; deviceIds: string[] }> {
    const userIds = new Set<string>();
    const deviceIds = new Set<string>();

    for (const b of this.blocks) {
      const actorIsBlocker =
        (actor.userId && b.blockerUserId === actor.userId) ||
        (actor.deviceId && b.blockerDeviceId === actor.deviceId);
      const actorIsBlocked =
        (actor.userId && b.blockedUserId === actor.userId) ||
        (actor.deviceId && b.blockedDeviceId === actor.deviceId);

      if (actorIsBlocker) {
        if (b.blockedUserId) userIds.add(b.blockedUserId);
        if (b.blockedDeviceId) deviceIds.add(b.blockedDeviceId);
      } else if (actorIsBlocked) {
        if (b.blockerUserId) userIds.add(b.blockerUserId);
        if (b.blockerDeviceId) deviceIds.add(b.blockerDeviceId);
      }
    }

    return { userIds: Array.from(userIds), deviceIds: Array.from(deviceIds) };
  }

  async freezeChat(
    chatId: string,
    reason: string,
    _actor?: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
  ): Promise<void> {
    if (!this.frozenChats.has(chatId)) {
      this.frozenChats.set(chatId, reason);
    }
  }

  async createAbuseReport(input: CreateAbuseReportInput): Promise<{ id: string; inserted: boolean }> {
    if (input.reportedUserId) {
      const existing = this.reports.find(
        (r) =>
          r.reporterKey === input.reporterKey && r.reportedUserId === input.reportedUserId,
      );
      if (existing) return { id: existing.id, inserted: false };
    }
    const id = this.nextUuid();
    this.reports.push({
      ...input,
      id,
      createdAt: new Date().toISOString(),
    });
    return { id, inserted: true };
  }

  async countDistinctReportersAndSuspendIfNeeded(input: {
    reportedUserId: string;
    threshold: number;
    banReason: string;
  }): Promise<{ distinctReporters: number; suspendedNow: boolean; email: string | null }> {
    const keys = new Set(
      this.reports
        .filter((r) => r.reportedUserId === input.reportedUserId)
        .map((r) => r.reporterKey),
    );
    const distinctReporters = keys.size;
    const user = this.users.get(input.reportedUserId);
    if (!user) {
      return { distinctReporters, suspendedNow: false, email: null };
    }
    user.strikeCount = distinctReporters;

    if (distinctReporters >= input.threshold && !user.bannedAt) {
      user.bannedAt = new Date().toISOString();
      user.banReason = input.banReason;
      user.sessionsDeleted = true;
      if (user.emailHmac) this.bannedEmailHashes.add(user.emailHmac);
      return { distinctReporters, suspendedNow: true, email: user.email };
    }
    return { distinctReporters, suspendedNow: false, email: null };
  }
}
