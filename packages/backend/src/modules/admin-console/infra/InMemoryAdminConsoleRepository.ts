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
import type { AdminConsoleRepository } from "../ports/AdminConsoleRepository";

export class InMemoryAdminConsoleRepository implements AdminConsoleRepository {
  hostOrgs = new Map<string, { org: HostOrganizationRow; ownerEmail: string; spacesCount: number }>();
  openPosts: SpaceFeedPostRow[] = [];
  publicAirNotes: AirNoteRow[] = [];
  abuseReports: ConsoleAbuseReportItemDto[] = [];
  bannedUsers = new Set<string>();
  pausedOrgIds = new Set<string>();
  auditLogs: ConsoleAuditLogDto[] = [];

  seedHostOrg(org: HostOrganizationRow, ownerEmail = "owner@venue.ch", spacesCount = 0) {
    this.hostOrgs.set(org.id, { org, ownerEmail, spacesCount });
  }

  async getOverviewCounts(): Promise<ConsoleOverviewOutput> {
    let unverifiedHostOrgs = 0;
    let verifiedHostOrgs = 0;
    let suspendedHostOrgs = 0;
    for (const entry of this.hostOrgs.values()) {
      if (entry.org.verification_status === "verified") verifiedHostOrgs++;
      else if (entry.org.verification_status === "suspended") suspendedHostOrgs++;
      else unverifiedHostOrgs++;
    }
    return {
      totalHostOrgs: this.hostOrgs.size,
      unverifiedHostOrgs,
      verifiedHostOrgs,
      suspendedHostOrgs,
      openFeedPostsCount: this.openPosts.length,
      publicAirNotesCount: this.publicAirNotes.length,
      recentReportsCount: this.abuseReports.length,
      suspendedConsumerUsersCount: this.bannedUsers.size,
    };
  }

  async listHostOrganizations(
    status?: HostVerificationStatusDto,
  ): Promise<ConsoleHostOrgItemDto[]> {
    const out: ConsoleHostOrgItemDto[] = [];
    for (const { org, ownerEmail, spacesCount } of this.hostOrgs.values()) {
      if (status && org.verification_status !== status) continue;
      out.push({
        id: org.id,
        ownerHostUserId: org.owner_host_user_id,
        businessName: org.business_name,
        businessType: org.business_type,
        addressLine: org.address_line,
        city: org.city,
        country: org.country,
        websiteUrl: org.website_url,
        contactPhone: org.contact_phone,
        taxOrRegId: org.tax_or_reg_id,
        planTier: org.plan_tier,
        subscriptionStatus: org.subscription_status,
        verificationStatus: org.verification_status,
        verifiedAt: org.verified_at ? Date.parse(org.verified_at) : null,
        verificationNote: org.verification_note,
        posProvider: org.pos_provider,
        erpExternalRef: org.erp_external_ref,
        createdAt: Date.parse(org.created_at),
        updatedAt: Date.parse(org.updated_at),
        ownerEmail,
        spacesCount,
      });
    }
    return out;
  }

  async findHostOrganizationById(orgId: string): Promise<HostOrganizationRow | null> {
    return this.hostOrgs.get(orgId)?.org ?? null;
  }

  async updateHostOrganizationReview(input: {
    orgId: string;
    status: HostVerificationStatusDto;
    note: string | null;
    adminEmail: string;
    verifiedAtIso: string | null;
  }): Promise<HostOrganizationRow | null> {
    const entry = this.hostOrgs.get(input.orgId);
    if (!entry) return null;
    entry.org = {
      ...entry.org,
      verification_status: input.status,
      verification_note: input.note,
      verified_by_email: input.adminEmail,
      verified_at: input.verifiedAtIso,
      updated_at: new Date().toISOString(),
    };
    return entry.org;
  }

  async pauseAllOrgSpaces(orgId: string): Promise<void> {
    this.pausedOrgIds.add(orgId);
  }

  async listOpenFeedPosts(): Promise<SpaceFeedPostRow[]> {
    return [...this.openPosts];
  }

  async listPublicAirNotes(): Promise<AirNoteRow[]> {
    return [...this.publicAirNotes];
  }

  async listAbuseReports(): Promise<ConsoleAbuseReportItemDto[]> {
    return [...this.abuseReports];
  }

  async suspendOrUnbanConsumerUser(input: {
    userId: string;
    suspend: boolean;
    reason: string | null;
  }): Promise<boolean> {
    if (input.suspend) {
      this.bannedUsers.add(input.userId);
    } else {
      this.bannedUsers.delete(input.userId);
    }
    for (const r of this.abuseReports) {
      if (r.reportedUserId === input.userId) {
        r.reportedUserBannedAt = input.suspend ? Date.now() : null;
      }
    }
    return true;
  }

  async insertAuditLog(input: {
    adminUserId: string;
    adminEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    reason: string | null;
  }): Promise<void> {
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminEmail: input.adminEmail,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      createdAt: Date.now(),
    });
  }

  async listAuditLogs(): Promise<ConsoleAuditLogDto[]> {
    return [...this.auditLogs];
  }
}
