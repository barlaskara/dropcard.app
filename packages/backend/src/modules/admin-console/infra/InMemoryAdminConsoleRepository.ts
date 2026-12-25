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
import type {
  AdminConsoleRepository,
  ConsoleConsumerEmailContext,
  ConsoleHostOrgEmailContext,
  ConsoleOperatorRow,
} from "../ports/AdminConsoleRepository";

export class InMemoryAdminConsoleRepository implements AdminConsoleRepository {
  hostOrgs = new Map<string, { org: HostOrganizationRow; ownerEmail: string; spacesCount: number }>();
  spaces = new Map<string, ConsoleSpaceItemDto>();
  openPosts: SpaceFeedPostRow[] = [];
  publicAirNotes: AirNoteRow[] = [];
  abuseReports: ConsoleAbuseReportItemDto[] = [];
  bannedUsers = new Set<string>();
  consumerEmails = new Map<string, string>();
  consumerUsers = new Map<string, ConsoleUserItemDto>();
  consumerUnreadCounts = new Map<
    string,
    { unreadChatCount: number; pendingRequestCount: number; latestPasskeyName?: string | null }
  >();
  devices = new Map<string, ConsoleDeviceItemDto>();
  operators = new Map<string, ConsoleOperatorRow>();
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
    options?: { search?: string; limit?: number },
  ): Promise<ConsoleHostOrgItemDto[]> {
    const q = options?.search?.trim().toLowerCase() ?? "";
    const limit = Math.min(200, Math.max(1, Math.floor(options?.limit ?? 150)));
    const out: ConsoleHostOrgItemDto[] = [];
    for (const { org, ownerEmail, spacesCount } of this.hostOrgs.values()) {
      if (status && org.verification_status !== status) continue;
      if (
        q &&
        org.id.toLowerCase() !== q &&
        !org.business_name.toLowerCase().includes(q) &&
        !ownerEmail.toLowerCase().includes(q) &&
        !(org.city ?? "").toLowerCase().includes(q)
      ) {
        continue;
      }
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
    return out.slice(0, limit);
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

  seedSpace(space: ConsoleSpaceItemDto) {
    this.spaces.set(space.dbId ?? space.id, space);
  }

  async listSpaces(input: {
    orgId?: string;
    search?: string;
    sinceIso: string;
    nowIso: string;
  }): Promise<ConsoleSpaceItemDto[]> {
    const q = input.search?.trim().toLowerCase() ?? "";
    const out: ConsoleSpaceItemDto[] = [];
    for (const sp of this.spaces.values()) {
      if (sp.id === "open") continue;
      if (input.orgId && sp.hostOrgId !== input.orgId) continue;
      if (
        q &&
        !sp.name.toLowerCase().includes(q) &&
        !sp.id.toLowerCase().includes(q) &&
        !(sp.hostBusinessName ?? "").toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push(sp);
    }
    return out;
  }

  async findSpaceById(spaceId: string): Promise<ConsoleSpaceItemDto | null> {
    return this.spaces.get(spaceId) ?? null;
  }

  async updateSpace(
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
  ): Promise<ConsoleSpaceItemDto | null> {
    const existing = this.spaces.get(spaceId);
    if (!existing || existing.id === "open") return null;
    const updated: ConsoleSpaceItemDto = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.description !== undefined ? { blurb: patch.description } : {}),
      ...(patch.lat !== undefined ? { lat: patch.lat } : {}),
      ...(patch.lng !== undefined ? { lng: patch.lng } : {}),
      ...(patch.radius_m !== undefined ? { radiusM: patch.radius_m } : {}),
      ...(patch.discoverable_on_map !== undefined ? { discoverableOnMap: patch.discoverable_on_map } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      ...(patch.require_preapproval !== undefined ? { requirePreapproval: patch.require_preapproval } : {}),
      ...(patch.feed_paused !== undefined ? { feedPaused: patch.feed_paused } : {}),
      ...(patch.checkin_ttl_minutes !== undefined ? { checkinTtlMinutes: patch.checkin_ttl_minutes } : {}),
      ...(patch.ends_at !== undefined ? { endsAt: patch.ends_at } : {}),
    };
    this.spaces.set(spaceId, updated);
    return updated;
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

  async findConsumerUserEmailById(
    userId: string,
  ): Promise<{ id: string; email: string } | null> {
    const email = this.consumerEmails.get(userId);
    return email ? { id: userId, email } : null;
  }

  async findHostOrgOwnerEmailById(
    orgId: string,
  ): Promise<{ orgId: string; businessName: string; email: string } | null> {
    const entry = this.hostOrgs.get(orgId);
    if (!entry) return null;
    return {
      orgId: entry.org.id,
      businessName: entry.org.business_name,
      email: entry.ownerEmail,
    };
  }

  async getConsumerEmailContext(userId: string): Promise<ConsoleConsumerEmailContext | null> {
    const user = this.consumerUsers.get(userId);
    const email = user?.email ?? this.consumerEmails.get(userId);
    if (!email) return null;
    const stats = this.consumerUnreadCounts.get(userId);
    return {
      id: userId,
      email,
      emailVerified: user?.emailVerified ?? true,
      bannedAt: user?.bannedAt ?? (this.bannedUsers.has(userId) ? Date.now() : null),
      banReason: user?.banReason ?? null,
      strikeCount: user?.strikeCount ?? 0,
      passkeyCount: user?.passkeyCount ?? 0,
      latestPasskeyName: stats?.latestPasskeyName ?? null,
      emailRemindersEnabled: user?.emailRemindersEnabled ?? true,
      unreadChatCount: stats?.unreadChatCount ?? 0,
      pendingRequestCount: stats?.pendingRequestCount ?? 0,
    };
  }

  async getHostOrgEmailContext(orgId: string): Promise<ConsoleHostOrgEmailContext | null> {
    const entry = this.hostOrgs.get(orgId);
    if (!entry) return null;
    return {
      orgId: entry.org.id,
      businessName: entry.org.business_name,
      businessType: entry.org.business_type,
      city: entry.org.city,
      country: entry.org.country,
      planTier: entry.org.plan_tier,
      subscriptionStatus: entry.org.subscription_status,
      verificationStatus: entry.org.verification_status,
      verificationNote: entry.org.verification_note,
      spacesCount: entry.spacesCount,
      ownerEmail: entry.ownerEmail,
    };
  }

  async insertAuditLog(input: {
    adminUserId: string;
    adminEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    reason: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminEmail: input.adminEmail,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      metadata: input.metadata ?? {},
      createdAt: Date.now(),
    });
  }

  async listAuditLogs(input?: {
    action?: string;
    adminEmail?: string;
    limit?: number;
  }): Promise<ConsoleAuditLogDto[]> {
    const limit = Math.min(200, Math.max(1, Math.floor(input?.limit ?? 100)));
    const action = input?.action?.trim() || null;
    const adminEmail = input?.adminEmail?.trim().toLowerCase() || null;
    return this.auditLogs
      .filter((log) => {
        if (action && log.action !== action) return false;
        if (adminEmail && log.adminEmail.toLowerCase() !== adminEmail) return false;
        return true;
      })
      .slice(0, limit);
  }

  seedConsumerUser(user: ConsoleUserItemDto) {
    this.consumerUsers.set(user.id, user);
    this.consumerEmails.set(user.id, user.email);
  }

  async listConsumerUsers(input: {
    search?: string;
    status?: "all" | "active" | "suspended";
    limit: number;
  }): Promise<ConsoleUserItemDto[]> {
    const q = input.search?.trim().toLowerCase() ?? "";
    const status = input.status ?? "all";
    const items: ConsoleUserItemDto[] = [];
    for (const u of this.consumerUsers.values()) {
      if (q && u.id.toLowerCase() !== q && !u.email.toLowerCase().includes(q)) continue;
      if (status === "active" && u.bannedAt != null) continue;
      if (status === "suspended" && u.bannedAt == null) continue;
      items.push({ ...u });
    }
    return items.sort((a, b) => b.createdAt - a.createdAt).slice(0, input.limit);
  }

  seedDevice(dev: ConsoleDeviceItemDto) {
    this.devices.set(dev.id, { ...dev });
  }

  async listDevices(input: {
    search?: string;
    filter?: ConsoleDevicesFilterDto;
    idleDays: number;
    limit: number;
  }): Promise<ConsoleDeviceItemDto[]> {
    const q = input.search?.trim().toLowerCase() ?? "";
    const filter = input.filter ?? "all";
    const idleCutoffMs = Date.now() - input.idleDays * 24 * 60 * 60 * 1000;
    const out: ConsoleDeviceItemDto[] = [];
    for (const d of this.devices.values()) {
      if (
        q &&
        d.id.toLowerCase() !== q &&
        !(d.platform ?? "").toLowerCase().includes(q) &&
        !(d.userEmail ?? "").toLowerCase().includes(q)
      ) {
        continue;
      }
      if (filter === "anonymous" && d.userId != null) continue;
      if (filter === "linked" && d.userId == null) continue;
      if (filter === "revoked" && d.revokedAt == null) continue;
      if (filter === "idle" && (d.userId != null || d.lastSeenAt >= idleCutoffMs)) continue;
      out.push({ ...d });
    }
    return out.sort((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, input.limit);
  }

  async moderateDevice(input: {
    deviceId: string;
    action: ConsoleDeviceModerateActionDto;
    freezeChats: boolean;
    reason: string | null;
  }): Promise<{
    found: boolean;
    cannotDeleteLinked?: boolean;
    frozenChatsCount: number;
  }> {
    const dev = this.devices.get(input.deviceId);
    if (!dev) return { found: false, frozenChatsCount: 0 };
    if (input.action === "revoke") {
      dev.revokedAt = dev.revokedAt ?? Date.now();
      return { found: true, frozenChatsCount: input.freezeChats ? dev.activeChatsCount : 0 };
    }
    if (input.action === "unrevoke") {
      dev.revokedAt = null;
      return { found: true, frozenChatsCount: 0 };
    }
    if (dev.userId != null) {
      return { found: true, cannotDeleteLinked: true, frozenChatsCount: 0 };
    }
    this.devices.delete(input.deviceId);
    return { found: true, frozenChatsCount: 0 };
  }

  async cleanupIdleAnonymousDevices(input: {
    idleDays: number;
    dryRun: boolean;
  }): Promise<number> {
    const cutoffMs = Date.now() - input.idleDays * 24 * 60 * 60 * 1000;
    const toDelete = [...this.devices.values()].filter(
      (d) =>
        d.userId == null &&
        d.lastSeenAt < cutoffMs &&
        d.activeChatsCount === 0 &&
        d.activeCheckinsCount === 0,
    );
    if (!input.dryRun) {
      for (const d of toDelete) {
        this.devices.delete(d.id);
      }
    }
    return toDelete.length;
  }

  async listOperators(): Promise<ConsoleOperatorRow[]> {
    return [...this.operators.values()].sort((a, b) => a.createdAt - b.createdAt);
  }

  async upsertOperator(input: {
    email: string;
    emailHmac: string;
    role: ConsoleAdminRoleDto;
    banned?: boolean;
    reason?: string | null;
  }): Promise<ConsoleOperatorRow> {
    const key = input.email.toLowerCase();
    const existing = this.operators.get(key);
    const next: ConsoleOperatorRow = existing
      ? {
          ...existing,
          role: input.role,
          bannedAt:
            input.banned === undefined
              ? existing.bannedAt
              : input.banned
                ? (existing.bannedAt ?? Date.now())
                : null,
        }
      : {
          id: crypto.randomUUID(),
          email: key,
          role: input.role,
          bannedAt: input.banned ? Date.now() : null,
          passkeyCount: 0,
          createdAt: Date.now(),
        };
    this.operators.set(key, next);
    return next;
  }
}
