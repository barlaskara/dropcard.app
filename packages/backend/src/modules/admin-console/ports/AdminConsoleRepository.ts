import type {
  ConsoleAbuseReportItemDto,
  ConsoleAdminRoleDto,
  ConsoleAuditLogDto,
  ConsoleDeviceItemDto,
  ConsoleDeviceModerateActionDto,
  ConsoleDevicesFilterDto,
  ConsoleHostOrgItemDto,
  ConsoleOverviewOutput,
  ConsoleSpaceItemDto,
  ConsoleUserItemDto,
  HostBusinessTypeDto,
  HostVerificationStatusDto,
} from "@dropnote/contracts";
import type { AirNoteRow } from "../../airnotes";
import type { HostOrganizationRow } from "../../host-portal";
import type { SpaceFeedPostRow } from "../../space-feed";

export interface AdminConsoleActor {
  adminUserId: string;
  email: string;
  role?: ConsoleAdminRoleDto;
}

export interface ConsoleOperatorRow {
  id: string;
  email: string;
  role: ConsoleAdminRoleDto;
  bannedAt: number | null;
  passkeyCount: number;
  createdAt: number;
}

export interface ConsoleConsumerEmailContext {
  id: string;
  email: string;
  emailVerified: boolean;
  bannedAt: number | null;
  banReason: string | null;
  strikeCount: number;
  passkeyCount: number;
  latestPasskeyName: string | null;
  emailRemindersEnabled: boolean;
  unreadChatCount: number;
  pendingRequestCount: number;
}

export interface ConsoleHostOrgEmailContext {
  orgId: string;
  businessName: string;
  businessType: string;
  city: string | null;
  country: string;
  planTier: string;
  subscriptionStatus: string;
  verificationStatus: HostVerificationStatusDto;
  verificationNote: string | null;
  spacesCount: number;
  ownerEmail: string;
}

export interface AdminConsoleRepository {
  getOverviewCounts(nowIso: string): Promise<ConsoleOverviewOutput>;
  listHostOrganizations(
    status?: HostVerificationStatusDto,
    options?: { search?: string; limit?: number },
  ): Promise<ConsoleHostOrgItemDto[]>;
  findHostOrganizationById(orgId: string): Promise<HostOrganizationRow | null>;
  updateHostOrganizationReview(input: {
    orgId: string;
    status: HostVerificationStatusDto;
    note: string | null;
    adminEmail: string;
    verifiedAtIso: string | null;
  }): Promise<HostOrganizationRow | null>;
  pauseAllOrgSpaces(orgId: string): Promise<void>;
  listSpaces(input: {
    orgId?: string;
    search?: string;
    sinceIso: string;
    nowIso: string;
  }): Promise<ConsoleSpaceItemDto[]>;
  findSpaceById(spaceId: string): Promise<ConsoleSpaceItemDto | null>;
  updateSpace(
    spaceId: string,
    patch: {
      name?: string;
      category?: HostBusinessTypeDto;
      description?: string;
      lat?: number | null;
      lng?: number | null;
      radius_m?: number;
      discoverable_on_map?: boolean;
      active?: boolean;
      require_preapproval?: boolean;
      feed_paused?: boolean;
      checkin_ttl_minutes?: number;
      ends_at?: string | null;
    },
    ctx: { sinceIso: string; nowIso: string },
  ): Promise<ConsoleSpaceItemDto | null>;
  listOpenFeedPosts(nowIso: string): Promise<SpaceFeedPostRow[]>;
  listPublicAirNotes(nowIso: string): Promise<AirNoteRow[]>;
  listAbuseReports(): Promise<ConsoleAbuseReportItemDto[]>;
  suspendOrUnbanConsumerUser(input: {
    userId: string;
    suspend: boolean;
    reason: string | null;
  }): Promise<boolean>;
  findConsumerUserEmailById?(userId: string): Promise<{ id: string; email: string } | null>;
  findHostOrgOwnerEmailById?(
    orgId: string,
  ): Promise<{ orgId: string; businessName: string; email: string } | null>;
  getConsumerEmailContext?(userId: string): Promise<ConsoleConsumerEmailContext | null>;
  getHostOrgEmailContext?(orgId: string): Promise<ConsoleHostOrgEmailContext | null>;
  insertAuditLog(input: {
    adminUserId: string;
    adminEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    reason: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  listAuditLogs(input?: {
    action?: string;
    adminEmail?: string;
    limit?: number;
  }): Promise<ConsoleAuditLogDto[]>;
  listConsumerUsers?(input: {
    search?: string;
    status?: "all" | "active" | "suspended";
    limit: number;
  }): Promise<ConsoleUserItemDto[]>;
  listDevices?(input: {
    search?: string;
    filter?: ConsoleDevicesFilterDto;
    idleDays: number;
    limit: number;
  }): Promise<ConsoleDeviceItemDto[]>;
  moderateDevice?(input: {
    deviceId: string;
    action: ConsoleDeviceModerateActionDto;
    freezeChats: boolean;
    reason: string | null;
  }): Promise<{
    found: boolean;
    cannotDeleteLinked?: boolean;
    frozenChatsCount: number;
  }>;
  cleanupIdleAnonymousDevices?(input: {
    idleDays: number;
    dryRun: boolean;
  }): Promise<number>;
  listOperators?(): Promise<ConsoleOperatorRow[]>;
  upsertOperator?(input: {
    email: string;
    emailHmac: string;
    role: ConsoleAdminRoleDto;
    banned?: boolean;
    reason?: string | null;
  }): Promise<ConsoleOperatorRow>;
}
