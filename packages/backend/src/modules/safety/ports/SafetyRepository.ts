import type {
  ReportReasonInput,
  SafetyTargetKind,
  UserBlockSummaryDto,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";

export interface SafetySnapshotMessage {
  id: string;
  sender_slot: string;
  body: string;
  created_at: string;
}

export interface ResolvedSafetyTarget {
  targetKind: SafetyTargetKind;
  sourceChatId: string | null;
  targetLabel: string;
  peerUserId: string | null;
  peerDeviceId: string | null;
  messageSnapshot: SafetySnapshotMessage[];
}

export interface CreateBlockRecordInput {
  blockerUserId: string | null;
  blockerDeviceId: string | null;
  blockedUserId: string | null;
  blockedDeviceId: string | null;
  sourceKind: SafetyTargetKind;
  sourceChatId: string | null;
  targetLabel: string;
  reason: string | null;
}

export interface CreateAbuseReportInput {
  reporterUserId: string | null;
  reporterDeviceId: string | null;
  reporterKey: string;
  reportedUserId: string | null;
  reportedDeviceId: string | null;
  targetKind: SafetyTargetKind;
  targetId: string;
  reason: ReportReasonInput;
  note: string | null;
  messageSnapshot: SafetySnapshotMessage[];
}

export interface SafetyRepository {
  resolveTargetForActor(input: {
    actor: ActorIdentity;
    anonToken?: string | null;
    targetKind: SafetyTargetKind;
    targetId: string;
  }): Promise<ResolvedSafetyTarget | null>;

  createBlock(input: CreateBlockRecordInput): Promise<{ id: string }>;

  listBlocks(actor: ActorIdentity): Promise<UserBlockSummaryDto[]>;

  deleteBlock(input: { blockId: string; actor: ActorIdentity }): Promise<boolean>;

  isBlockedBetween(input: {
    actor: ActorIdentity;
    peerUserId?: string | null;
    peerDeviceId?: string | null;
  }): Promise<boolean>;

  getBlockedPeers(actor: ActorIdentity): Promise<{ userIds: string[]; deviceIds: string[] }>;

  freezeChat(
    chatId: string,
    reason: string,
    actor?: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
  ): Promise<void>;

  createAbuseReport(input: CreateAbuseReportInput): Promise<{ id: string; inserted: boolean }>;

  countDistinctReportersAndSuspendIfNeeded(input: {
    reportedUserId: string;
    threshold: number;
    banReason: string;
  }): Promise<{ distinctReporters: number; suspendedNow: boolean; email: string | null }>;
}
