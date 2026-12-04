import type {
  AirNoteStatusDto,
  AirNoteVisibilityDto,
  ConsoleAbuseReportItemDto,
  ConsoleAuditLogDto,
  ConsoleHostOrgItemDto,
  ConsoleOverviewOutput,
  HostBusinessTypeDto,
  HostPlanTierDto,
  HostSubscriptionStatusDto,
  HostVerificationStatusDto,
  SpacePostStatusDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import type { AirNoteRow } from "../../airnotes";
import type { HostOrganizationRow } from "../../host-portal";
import { parseDevicePresence } from "../../radar";
import type { SpaceFeedPostRow } from "../../space-feed";
import type { AdminConsoleRepository } from "../ports/AdminConsoleRepository";

function toIso(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

function mapHostOrgRow(r: Record<string, unknown>): HostOrganizationRow {
  return {
    id: String(r.id),
    owner_host_user_id: String(r.owner_host_user_id),
    business_name: String(r.business_name),
    business_type: r.business_type as HostBusinessTypeDto,
    address_line: (r.address_line as string | null) ?? null,
    city: (r.city as string | null) ?? null,
    country: String(r.country ?? "CH"),
    website_url: (r.website_url as string | null) ?? null,
    contact_phone: (r.contact_phone as string | null) ?? null,
    tax_or_reg_id: (r.tax_or_reg_id as string | null) ?? null,
    plan_tier: r.plan_tier as HostPlanTierDto,
    subscription_status: r.subscription_status as HostSubscriptionStatusDto,
    verification_status: r.verification_status as HostVerificationStatusDto,
    verified_at: r.verified_at ? toIso(r.verified_at as string | Date) : null,
    verified_by_email: (r.verified_by_email as string | null) ?? null,
    verification_note: (r.verification_note as string | null) ?? null,
    pos_provider: (r.pos_provider as string | null) ?? null,
    erp_external_ref: (r.erp_external_ref as string | null) ?? null,
    created_at: toIso(r.created_at as string | Date),
    updated_at: toIso(r.updated_at as string | Date),
  };
}

export class PostgresAdminConsoleRepository implements AdminConsoleRepository {
  constructor(private readonly getPool: () => Pool) {}

  async getOverviewCounts(nowIso: string): Promise<ConsoleOverviewOutput> {
    const pool = this.getPool();
    const [orgsRes, postsRes, airRes, repRes, bannedRes] = await Promise.all([
      pool.query(
        `SELECT
           count(*)::int AS total,
           count(*) FILTER (WHERE verification_status = 'unverified')::int AS unverified,
           count(*) FILTER (WHERE verification_status = 'verified')::int AS verified,
           count(*) FILTER (WHERE verification_status = 'suspended')::int AS suspended
         FROM public.host_organizations`,
      ),
      pool.query(
        `SELECT count(*)::int AS cnt
         FROM public.space_posts sp
         JOIN public.spaces s ON s.id = sp.space_id
         WHERE s.short_id = 'open'
           AND sp.expires_at > $1::timestamptz
           AND sp.status <> 'removed'`,
        [nowIso],
      ),
      pool.query(
        `SELECT count(*)::int AS cnt
         FROM public.air_notes
         WHERE visibility = 'public'
           AND expires_at > $1::timestamptz
           AND status <> 'removed'`,
        [nowIso],
      ),
      pool.query(`SELECT count(*)::int AS cnt FROM public.abuse_reports`),
      pool.query(`SELECT count(*)::int AS cnt FROM public.users WHERE banned_at IS NOT NULL`),
    ]);

    const o = orgsRes.rows[0] as
      | { total?: number; unverified?: number; verified?: number; suspended?: number }
      | undefined;

    return {
      totalHostOrgs: Number(o?.total ?? 0),
      unverifiedHostOrgs: Number(o?.unverified ?? 0),
      verifiedHostOrgs: Number(o?.verified ?? 0),
      suspendedHostOrgs: Number(o?.suspended ?? 0),
      openFeedPostsCount: Number((postsRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0),
      publicAirNotesCount: Number((airRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0),
      recentReportsCount: Number((repRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0),
      suspendedConsumerUsersCount: Number((bannedRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0),
    };
  }

  async listHostOrganizations(
    status?: HostVerificationStatusDto,
  ): Promise<ConsoleHostOrgItemDto[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT o.*,
              u.email AS owner_email,
              (SELECT count(*)::int FROM public.spaces s WHERE s.host_org_id = o.id) AS spaces_count
       FROM public.host_organizations o
       JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE ($1::text IS NULL OR o.verification_status = $1)
       ORDER BY o.created_at DESC
       LIMIT 150`,
      [status ?? null],
    );

    return res.rows.map((r) => {
      const raw = r as Record<string, unknown>;
      const mapped = mapHostOrgRow(raw);
      return {
        id: mapped.id,
        ownerHostUserId: mapped.owner_host_user_id,
        businessName: mapped.business_name,
        businessType: mapped.business_type,
        addressLine: mapped.address_line,
        city: mapped.city,
        country: mapped.country,
        websiteUrl: mapped.website_url,
        contactPhone: mapped.contact_phone,
        taxOrRegId: mapped.tax_or_reg_id,
        planTier: mapped.plan_tier,
        subscriptionStatus: mapped.subscription_status,
        verificationStatus: mapped.verification_status,
        verifiedAt: mapped.verified_at ? Date.parse(mapped.verified_at) : null,
        verificationNote: mapped.verification_note,
        posProvider: mapped.pos_provider,
        erpExternalRef: mapped.erp_external_ref,
        createdAt: Date.parse(mapped.created_at),
        updatedAt: Date.parse(mapped.updated_at),
        ownerEmail: String(raw.owner_email ?? ""),
        spacesCount: Number(raw.spaces_count ?? 0),
      };
    });
  }

  async findHostOrganizationById(orgId: string): Promise<HostOrganizationRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT * FROM public.host_organizations WHERE id = $1::uuid LIMIT 1`,
      [orgId],
    );
    return res.rows[0] ? mapHostOrgRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async updateHostOrganizationReview(input: {
    orgId: string;
    status: HostVerificationStatusDto;
    note: string | null;
    adminEmail: string;
    verifiedAtIso: string | null;
  }): Promise<HostOrganizationRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.host_organizations
       SET verification_status = $2,
           verification_note = $3,
           verified_by_email = $4,
           verified_at = $5::timestamptz
       WHERE id = $1::uuid
       RETURNING *`,
      [input.orgId, input.status, input.note, input.adminEmail, input.verifiedAtIso],
    );
    return res.rows[0] ? mapHostOrgRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async pauseAllOrgSpaces(orgId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(
      `UPDATE public.spaces SET active = false WHERE host_org_id = $1::uuid`,
      [orgId],
    );
  }

  async listOpenFeedPosts(nowIso: string): Promise<SpaceFeedPostRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT sp.id, sp.space_id, s.short_id, sp.author_user_id, sp.author_device_id,
              p.first_name, d.label AS device_label, sp.body, sp.lat, sp.lng, sp.location_label,
              sp.status, sp.pinned, sp.upvotes, sp.downvotes, sp.score, sp.comments_count,
              sp.expires_at, sp.edited_at, sp.created_at
       FROM public.space_posts sp
       JOIN public.spaces s ON s.id = sp.space_id
       LEFT JOIN public.profiles p ON p.id = sp.author_user_id
       LEFT JOIN public.devices d ON d.id = sp.author_device_id
       WHERE s.short_id = 'open'
         AND sp.status <> 'removed'
         AND sp.expires_at > $1::timestamptz
       ORDER BY sp.created_at DESC
       LIMIT 100`,
      [nowIso],
    );

    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      const meta = parseDevicePresence(r.device_label as string | null);
      const authorId = String(r.author_user_id);
      const deviceId = (r.author_device_id as string | null) ?? null;
      return {
        id: String(r.id),
        space_id: String(r.space_id),
        short_id: String(r.short_id),
        author_user_id: authorId,
        author_device_id: deviceId,
        author_display_hint:
          (r.first_name as string | null)?.trim() ||
          meta.displayHint ||
          `Visitor #${(deviceId ?? authorId).slice(0, 4).toUpperCase()}`,
        author_avatar_seed: meta.avatarSeed || deviceId || authorId,
        author_avatar_config: meta.avatarConfig ?? null,
        is_host: false,
        body: String(r.body),
        lat: r.lat !== null && r.lat !== undefined ? Number(r.lat) : null,
        lng: r.lng !== null && r.lng !== undefined ? Number(r.lng) : null,
        location_label: (r.location_label as string | null) ?? null,
        status: r.status as SpacePostStatusDto,
        pinned: Boolean(r.pinned),
        upvotes: Number(r.upvotes ?? 0),
        downvotes: Number(r.downvotes ?? 0),
        score: Number(r.score ?? 0),
        my_vote: 0,
        comments_count: Number(r.comments_count ?? 0),
        expires_at: toIso(r.expires_at as string | Date),
        edited_at: r.edited_at ? toIso(r.edited_at as string | Date) : null,
        created_at: toIso(r.created_at as string | Date),
      };
    });
  }

  async listPublicAirNotes(nowIso: string): Promise<AirNoteRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT an.id, an.author_user_id, an.author_device_id, p.first_name, d.label AS device_label,
              an.visibility, an.body, an.place_label, an.lat, an.lng, an.radius_m, an.status,
              an.upvotes, an.downvotes, an.score, an.comments_count, an.expires_at, an.edited_at, an.created_at
       FROM public.air_notes an
       LEFT JOIN public.profiles p ON p.id = an.author_user_id
       LEFT JOIN public.devices d ON d.id = an.author_device_id
       WHERE an.visibility = 'public'
         AND an.status <> 'removed'
         AND an.expires_at > $1::timestamptz
       ORDER BY an.created_at DESC
       LIMIT 100`,
      [nowIso],
    );

    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      const meta = parseDevicePresence(r.device_label as string | null);
      const authorId = String(r.author_user_id);
      const deviceId = (r.author_device_id as string | null) ?? null;
      return {
        id: String(r.id),
        author_user_id: authorId,
        author_device_id: deviceId,
        author_display_hint:
          (r.first_name as string | null)?.trim() ||
          meta.displayHint ||
          `Visitor #${(deviceId ?? authorId).slice(0, 4).toUpperCase()}`,
        author_avatar_seed: meta.avatarSeed || deviceId || authorId,
        author_avatar_config: meta.avatarConfig ?? null,
        visibility: r.visibility as AirNoteVisibilityDto,
        body: String(r.body),
        place_label: (r.place_label as string | null) ?? null,
        lat: Number(r.lat),
        lng: Number(r.lng),
        radius_m: Number(r.radius_m),
        status: r.status as AirNoteStatusDto,
        upvotes: Number(r.upvotes ?? 0),
        downvotes: Number(r.downvotes ?? 0),
        score: Number(r.score ?? 0),
        my_vote: 0,
        comments_count: Number(r.comments_count ?? 0),
        expires_at: toIso(r.expires_at as string | Date),
        edited_at: r.edited_at ? toIso(r.edited_at as string | Date) : null,
        created_at: toIso(r.created_at as string | Date),
      };
    });
  }

  async listAbuseReports(): Promise<ConsoleAbuseReportItemDto[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ar.id, ar.target_kind, ar.target_id, ar.reason, ar.note,
              ar.reported_user_id, ar.created_at,
              u.banned_at AS user_banned_at,
              COALESCE(u.strike_count, 0) AS user_strike_count
       FROM public.abuse_reports ar
       LEFT JOIN public.users u ON u.id = ar.reported_user_id
       ORDER BY ar.created_at DESC
       LIMIT 100`,
    );

    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: String(r.id),
        targetKind: String(r.target_kind),
        targetId: String(r.target_id),
        reason: String(r.reason),
        note: (r.note as string | null) ?? null,
        reportedUserId: (r.reported_user_id as string | null) ?? null,
        reportedUserBannedAt: r.user_banned_at ? Date.parse(toIso(r.user_banned_at as string | Date)) : null,
        reportedUserStrikeCount: Number(r.user_strike_count ?? 0),
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
      };
    });
  }

  async suspendOrUnbanConsumerUser(input: {
    userId: string;
    suspend: boolean;
    reason: string | null;
  }): Promise<boolean> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const userRes = await client.query(
        `SELECT email_hmac FROM public.users WHERE id = $1::uuid LIMIT 1`,
        [input.userId],
      );
      if ((userRes.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      const emailHmac = (userRes.rows[0] as { email_hmac?: string | null })?.email_hmac ?? null;

      if (input.suspend) {
        await client.query(
          `UPDATE public.users
           SET banned_at = COALESCE(banned_at, now()),
               ban_reason = COALESCE($2, ban_reason, 'Suspended by DropNote Console')
           WHERE id = $1::uuid`,
          [input.userId, input.reason],
        );
        if (emailHmac) {
          await client.query(
            `INSERT INTO public.banned_email_hashes (email_hmac, reason)
             VALUES ($1, $2)
             ON CONFLICT (email_hmac) DO NOTHING`,
            [emailHmac, input.reason ?? "Suspended by DropNote Console"],
          );
        }
        await client.query(`DELETE FROM public.auth_sessions WHERE user_id = $1::uuid`, [
          input.userId,
        ]);
      } else {
        await client.query(
          `UPDATE public.users SET banned_at = NULL, ban_reason = NULL WHERE id = $1::uuid`,
          [input.userId],
        );
        if (emailHmac) {
          await client.query(`DELETE FROM public.banned_email_hashes WHERE email_hmac = $1`, [
            emailHmac,
          ]);
        }
      }
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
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
    const pool = this.getPool();
    await pool.query(
      `INSERT INTO public.admin_audit_logs (
         admin_user_id, admin_email, action, target_type, target_id, reason, metadata
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        input.adminUserId,
        input.adminEmail,
        input.action,
        input.targetType,
        input.targetId,
        input.reason,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  }

  async listAuditLogs(): Promise<ConsoleAuditLogDto[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT id, admin_email, action, target_type, target_id, reason, created_at
       FROM public.admin_audit_logs
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: String(r.id),
        adminEmail: String(r.admin_email),
        action: String(r.action),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        reason: (r.reason as string | null) ?? null,
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
      };
    });
  }
}
