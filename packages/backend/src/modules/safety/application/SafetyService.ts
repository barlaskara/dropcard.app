import type {
  SafetyBlockInput,
  SafetyBlockOutput,
  SafetyBlocksListOutput,
  SafetyReportInput,
  SafetyReportOutput,
  SafetyUnblockInput,
  SafetyUnblockOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import {
  renderEnforcementNoticeEmail,
  resolveManagedEmailTemplate,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import { NotFoundError, UnauthorizedError, ValidationError } from "../../../kernel/errors";
import type { SafetyRepository } from "../ports/SafetyRepository";

export const AUTO_SUSPEND_REPORTER_THRESHOLD = 3;
export const AUTO_SUSPEND_BAN_REASON =
  "Account suspended following multiple independent safety reports from the community.";

export interface SafetyServiceDeps {
  repo: SafetyRepository;
  emailSender?: EmailSenderPort | null;
  emailTemplateStore?: EmailTemplateOverrideProvider | null;
  getSafetyAppealEmail?: () => Promise<string>;
  appUrl?: string;
}

function assertHasActor(actor: ActorIdentity): void {
  if (!actor.userId && !actor.deviceId) {
    throw new UnauthorizedError("Verified device or account session required.");
  }
}

function isSameActor(
  actor: ActorIdentity,
  peerUserId: string | null,
  peerDeviceId: string | null,
): boolean {
  if (actor.userId && peerUserId && actor.userId === peerUserId) return true;
  if (actor.deviceId && peerDeviceId && actor.deviceId === peerDeviceId) return true;
  return false;
}

export class SafetyService {
  private readonly repo: SafetyRepository;
  private readonly emailSender: EmailSenderPort | null;
  private readonly emailTemplateStore: EmailTemplateOverrideProvider | null;
  private readonly getSafetyAppealEmail?: () => Promise<string>;
  private readonly appUrl: string;

  constructor(deps: SafetyServiceDeps) {
    this.repo = deps.repo;
    this.emailSender = deps.emailSender ?? null;
    this.emailTemplateStore = deps.emailTemplateStore ?? null;
    this.getSafetyAppealEmail = deps.getSafetyAppealEmail;
    this.appUrl = deps.appUrl ?? "https://dropnote.ch";
  }

  async report(actor: ActorIdentity, input: SafetyReportInput): Promise<SafetyReportOutput> {
    assertHasActor(actor);

    const resolved = await this.repo.resolveTargetForActor({
      actor,
      anonToken: input.anonToken ?? actor.anonToken,
      targetKind: input.targetKind,
      targetId: input.targetId,
    });
    if (!resolved) {
      throw new NotFoundError("Target could not be found for safety reporting.");
    }

    if (isSameActor(actor, resolved.peerUserId, resolved.peerDeviceId)) {
      throw new ValidationError("You cannot report yourself.");
    }

    const reporterKey = actor.userId
      ? `user:${actor.userId}`
      : `device:${actor.deviceId!}`;

    const reportRow = await this.repo.createAbuseReport({
      reporterUserId: actor.userId,
      reporterDeviceId: actor.deviceId,
      reporterKey,
      reportedUserId: resolved.peerUserId,
      reportedDeviceId: resolved.peerDeviceId,
      targetKind: resolved.targetKind,
      targetId: input.targetId,
      reason: input.reason,
      note: input.note?.trim() || null,
      messageSnapshot: resolved.messageSnapshot,
    });

    let blocked = false;
    if (input.alsoBlock && (resolved.peerUserId || resolved.peerDeviceId)) {
      await this.repo.createBlock({
        blockerUserId: actor.userId,
        blockerDeviceId: actor.deviceId,
        blockedUserId: resolved.peerUserId,
        blockedDeviceId: resolved.peerDeviceId,
        sourceKind: resolved.targetKind,
        sourceChatId: resolved.sourceChatId,
        targetLabel: resolved.targetLabel,
        reason: input.reason,
      });
      blocked = true;
      if (resolved.sourceChatId) {
        await this.repo.freezeChat(resolved.sourceChatId, "blocked_and_reported", actor);
      }
    }

    if (resolved.peerUserId) {
      const outcome = await this.repo.countDistinctReportersAndSuspendIfNeeded({
        reportedUserId: resolved.peerUserId,
        threshold: AUTO_SUSPEND_REPORTER_THRESHOLD,
        banReason: AUTO_SUSPEND_BAN_REASON,
      });

      if (outcome.suspendedNow && outcome.email && this.emailSender) {
        try {
          const appealEmail =
            (await this.getSafetyAppealEmail?.().catch(() => ""))?.trim() ||
            "safety@dropnote.ch";
          const emailContent = await resolveManagedEmailTemplate({
            key: "enforcement_notice",
            variables: {
              reason: AUTO_SUSPEND_BAN_REASON,
              appealEmail,
              appUrl: this.appUrl,
            },
            templateStore: this.emailTemplateStore ?? undefined,
            fallback: () =>
              renderEnforcementNoticeEmail({
                reason: AUTO_SUSPEND_BAN_REASON,
                appealEmail,
                appUrl: this.appUrl,
              }),
          });
          await this.emailSender.send({
            to: outcome.email,
            subject: emailContent.subject,
            text: emailContent.text,
            html: emailContent.html,
            category: "enforcement",
          });
        } catch {
          // Non-fatal: enforcement state is already persisted cleanly.
        }
      }
    }

    return {
      ok: true,
      reportId: reportRow.id,
      blocked,
    };
  }

  async block(actor: ActorIdentity, input: SafetyBlockInput): Promise<SafetyBlockOutput> {
    assertHasActor(actor);

    const resolved = await this.repo.resolveTargetForActor({
      actor,
      anonToken: input.anonToken ?? actor.anonToken,
      targetKind: input.targetKind,
      targetId: input.targetId,
    });
    if (!resolved) {
      throw new NotFoundError("Target could not be found to block.");
    }

    if (isSameActor(actor, resolved.peerUserId, resolved.peerDeviceId)) {
      throw new ValidationError("You cannot block yourself.");
    }

    if (!resolved.peerUserId && !resolved.peerDeviceId) {
      throw new ValidationError("No identifiable peer to block.");
    }

    const block = await this.repo.createBlock({
      blockerUserId: actor.userId,
      blockerDeviceId: actor.deviceId,
      blockedUserId: resolved.peerUserId,
      blockedDeviceId: resolved.peerDeviceId,
      sourceKind: resolved.targetKind,
      sourceChatId: resolved.sourceChatId,
      targetLabel: resolved.targetLabel,
      reason: input.reason?.trim() || null,
    });

    if (resolved.sourceChatId) {
      await this.repo.freezeChat(resolved.sourceChatId, "blocked", actor);
    }

    return {
      ok: true,
      blockId: block.id,
    };
  }

  async unblock(actor: ActorIdentity, input: SafetyUnblockInput): Promise<SafetyUnblockOutput> {
    assertHasActor(actor);
    const removed = await this.repo.deleteBlock({ blockId: input.blockId, actor });
    if (!removed) {
      throw new NotFoundError("Block entry not found.");
    }
    return { ok: true };
  }

  async listBlocks(actor: ActorIdentity): Promise<SafetyBlocksListOutput> {
    assertHasActor(actor);
    const blocks = await this.repo.listBlocks(actor);
    return { blocks };
  }

  async isBlockedBetween(input: {
    actor: ActorIdentity;
    peerUserId?: string | null;
    peerDeviceId?: string | null;
  }): Promise<boolean> {
    return await this.repo.isBlockedBetween(input);
  }

  async getBlockedPeers(actor: ActorIdentity): Promise<{ userIds: string[]; deviceIds: string[] }> {
    return await this.repo.getBlockedPeers(actor);
  }
}
