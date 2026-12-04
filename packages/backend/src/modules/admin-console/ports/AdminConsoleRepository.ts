import type {
  ConsoleAbuseReportItemDto,
  ConsoleAuditLogDto,
  ConsoleHostOrgItemDto,
  ConsoleOverviewOutput,
  HostVerificationStatusDto,
} from "@dropnote/contracts";
import type { AirNoteRow } from "../../airnotes";
import type { HostOrganizationRow } from "../../host-portal";
import type { SpaceFeedPostRow } from "../../space-feed";

export interface AdminConsoleActor {
  adminUserId: string;
  email: string;
}

export interface AdminConsoleRepository {
  getOverviewCounts(nowIso: string): Promise<ConsoleOverviewOutput>;
  listHostOrganizations(status?: HostVerificationStatusDto): Promise<ConsoleHostOrgItemDto[]>;
  findHostOrganizationById(orgId: string): Promise<HostOrganizationRow | null>;
  updateHostOrganizationReview(input: {
    orgId: string;
    status: HostVerificationStatusDto;
    note: string | null;
    adminEmail: string;
    verifiedAtIso: string | null;
  }): Promise<HostOrganizationRow | null>;
  pauseAllOrgSpaces(orgId: string): Promise<void>;
  listOpenFeedPosts(nowIso: string): Promise<SpaceFeedPostRow[]>;
  listPublicAirNotes(nowIso: string): Promise<AirNoteRow[]>;
  listAbuseReports(): Promise<ConsoleAbuseReportItemDto[]>;
  suspendOrUnbanConsumerUser(input: {
    userId: string;
    suspend: boolean;
    reason: string | null;
  }): Promise<boolean>;
  insertAuditLog(input: {
    adminUserId: string;
    adminEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    reason: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  listAuditLogs(): Promise<ConsoleAuditLogDto[]>;
}
