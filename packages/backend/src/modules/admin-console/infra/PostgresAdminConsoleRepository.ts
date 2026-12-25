import type {
  AirNoteStatusDto,
  AirNoteVisibilityDto,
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
import type {
  AdminConsoleRepository,
  ConsoleConsumerEmailContext,
  ConsoleHostOrgEmailContext,
  ConsoleOperatorRow,
} from "../ports/AdminConsoleRepository";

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
    options?: { search?: string; limit?: number },
  ): Promise<ConsoleHostOrgItemDto[]> {
    const pool = this.getPool();
    const limit = Math.min(200, Math.max(1, Math.floor(options?.limit ?? 150)));
    const trimmedSearch = options?.search?.trim() || null;
    const likePattern = trimmedSearch ? `%${trimmedSearch}%` : null;
    const res = await pool.query(
      `SELECT o.*,
              u.email AS owner_email,
              (SELECT count(*)::int FROM public.spaces s WHERE s.host_org_id = o.id) AS spaces_count
       FROM public.host_organizations o
       JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE ($1::text IS NULL OR o.verification_status = $1)
         AND (
           $2::text IS NULL
           OR o.id::text = $2
           OR o.business_name ILIKE $3
           OR u.email ILIKE $3
           OR COALESCE(o.city, '') ILIKE $3
         )
       ORDER BY o.created_at DESC
       LIMIT $4`,
      [status ?? null, trimmedSearch, likePattern, limit],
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

  private mapConsoleSpaceRow(r: Record<string, unknown>): ConsoleSpaceItemDto {
    return {
      id: String(r.short_id),
      dbId: String(r.id),
      name: String(r.name),
      category: (r.category as string | null) ?? "other",
      blurb: (r.description as string | null) ?? "",
      hostedByMe: false,
      active: Boolean(r.active),
      createdAt: Date.parse(toIso(r.created_at as string | Date)),
      liveVisitors: r.live_visitors != null ? Number(r.live_visitors) : 0,
      lat: r.lat != null ? Number(r.lat) : null,
      lng: r.lng != null ? Number(r.lng) : null,
      radiusM: r.radius_m != null ? Number(r.radius_m) : 300,
      discoverableOnMap: r.discoverable_on_map !== false,
      requirePreapproval: Boolean(r.require_preapproval),
      feedPaused: Boolean(r.feed_paused),
      checkinTtlMinutes: r.checkin_ttl_minutes != null ? Number(r.checkin_ttl_minutes) : 180,
      endsAt: r.ends_at ? toIso(r.ends_at as string | Date) : null,
      hostOrgId: (r.host_org_id as string | null) ?? null,
      hostBusinessName: (r.host_business_name as string | null) ?? null,
      hostOwnerEmail: (r.host_owner_email as string | null) ?? null,
      hostVerificationStatus: (r.host_verification_status as HostVerificationStatusDto | null) ?? null,
    };
  }

  async listSpaces(input: {
    orgId?: string;
    search?: string;
    sinceIso: string;
    nowIso: string;
  }): Promise<ConsoleSpaceItemDto[]> {
    const pool = this.getPool();
    const cleanSearch = input.search?.trim() ? `%${input.search.trim()}%` : null;
    const res = await pool.query(
      `SELECT s.id, s.short_id, s.name, s.category, s.description, s.lat, s.lng, s.radius_m,
              s.discoverable_on_map, s.require_preapproval, s.feed_paused, s.checkin_ttl_minutes,
              s.active, s.ends_at, s.created_at, s.host_org_id,
              o.business_name AS host_business_name,
              o.verification_status AS host_verification_status,
              u.email AS host_owner_email,
              (
                SELECT count(*)::int
                FROM public.pool_checkins pc
                WHERE pc.space_id = s.id
                  AND pc.paused_at IS NULL
                  AND pc.last_seen_at >= $1::timestamptz
                  AND (pc.expires_at IS NULL OR pc.expires_at > $2::timestamptz)
              ) AS live_visitors
       FROM public.spaces s
       LEFT JOIN public.host_organizations o ON o.id = s.host_org_id
       LEFT JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE s.short_id <> 'open'
         AND ($3::uuid IS NULL OR s.host_org_id = $3::uuid)
         AND (
           $4::text IS NULL
           OR s.name ILIKE $4
           OR s.short_id ILIKE $4
           OR COALESCE(o.business_name, '') ILIKE $4
         )
       ORDER BY s.created_at DESC
       LIMIT 150`,
      [input.sinceIso, input.nowIso, input.orgId ?? null, cleanSearch],
    );
    return res.rows.map((r) => this.mapConsoleSpaceRow(r as Record<string, unknown>));
  }

  async findSpaceById(spaceId: string): Promise<ConsoleSpaceItemDto | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT s.id, s.short_id, s.name, s.category, s.description, s.lat, s.lng, s.radius_m,
              s.discoverable_on_map, s.require_preapproval, s.feed_paused, s.checkin_ttl_minutes,
              s.active, s.ends_at, s.created_at, s.host_org_id,
              o.business_name AS host_business_name,
              o.verification_status AS host_verification_status,
              u.email AS host_owner_email,
              0 AS live_visitors
       FROM public.spaces s
       LEFT JOIN public.host_organizations o ON o.id = s.host_org_id
       LEFT JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE s.id = $1::uuid
       LIMIT 1`,
      [spaceId],
    );
    return res.rows[0] ? this.mapConsoleSpaceRow(res.rows[0] as Record<string, unknown>) : null;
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
    ctx: { sinceIso: string; nowIso: string },
  ): Promise<ConsoleSpaceItemDto | null> {
    const pool = this.getPool();
    const sets: string[] = [];
    const vals: unknown[] = [spaceId];
    let idx = 2;

    if (patch.name !== undefined) {
      sets.push(`name = $${idx++}`);
      vals.push(patch.name);
    }
    if (patch.category !== undefined) {
      sets.push(`category = $${idx++}`);
      vals.push(patch.category);
    }
    if (patch.description !== undefined) {
      sets.push(`description = $${idx++}`);
      vals.push(patch.description);
    }
    if (patch.lat !== undefined) {
      sets.push(`lat = $${idx++}`);
      vals.push(patch.lat);
    }
    if (patch.lng !== undefined) {
      sets.push(`lng = $${idx++}`);
      vals.push(patch.lng);
    }
    if (patch.radius_m !== undefined) {
      sets.push(`radius_m = $${idx++}`);
      vals.push(patch.radius_m);
    }
    if (patch.discoverable_on_map !== undefined) {
      sets.push(`discoverable_on_map = $${idx++}`);
      vals.push(patch.discoverable_on_map);
    }
    if (patch.active !== undefined) {
      sets.push(`active = $${idx++}`);
      vals.push(patch.active);
    }
    if (patch.require_preapproval !== undefined) {
      sets.push(`require_preapproval = $${idx++}`);
      vals.push(patch.require_preapproval);
    }
    if (patch.feed_paused !== undefined) {
      sets.push(`feed_paused = $${idx++}`);
      vals.push(patch.feed_paused);
    }
    if (patch.checkin_ttl_minutes !== undefined) {
      sets.push(`checkin_ttl_minutes = $${idx++}`);
      vals.push(patch.checkin_ttl_minutes);
    }
    if (patch.ends_at !== undefined) {
      sets.push(`ends_at = $${idx++}::timestamptz`);
      vals.push(patch.ends_at);
    }

    if (sets.length > 0) {
      const upd = await pool.query(
        `UPDATE public.spaces SET ${sets.join(", ")} WHERE id = $1::uuid AND short_id <> 'open' RETURNING id`,
        vals,
      );
      if ((upd.rowCount ?? 0) === 0) return null;
    }

    const res = await pool.query(
      `SELECT s.id, s.short_id, s.name, s.category, s.description, s.lat, s.lng, s.radius_m,
              s.discoverable_on_map, s.require_preapproval, s.feed_paused, s.checkin_ttl_minutes,
              s.active, s.ends_at, s.created_at, s.host_org_id,
              o.business_name AS host_business_name,
              o.verification_status AS host_verification_status,
              u.email AS host_owner_email,
              (
                SELECT count(*)::int
                FROM public.pool_checkins pc
                WHERE pc.space_id = s.id
                  AND pc.paused_at IS NULL
                  AND pc.last_seen_at >= $2::timestamptz
                  AND (pc.expires_at IS NULL OR pc.expires_at > $3::timestamptz)
              ) AS live_visitors
       FROM public.spaces s
       LEFT JOIN public.host_organizations o ON o.id = s.host_org_id
       LEFT JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE s.id = $1::uuid AND s.short_id <> 'open'
       LIMIT 1`,
      [spaceId, ctx.sinceIso, ctx.nowIso],
    );
    return res.rows[0] ? this.mapConsoleSpaceRow(res.rows[0] as Record<string, unknown>) : null;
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
              ar.reported_user_id, ar.reported_device_id, ar.created_at,
              u.banned_at AS user_banned_at,
              COALESCE(u.strike_count, 0) AS user_strike_count,
              d.revoked_at AS device_revoked_at
       FROM public.abuse_reports ar
       LEFT JOIN public.users u ON u.id = ar.reported_user_id
       LEFT JOIN public.devices d ON d.id = ar.reported_device_id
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
        reportedDeviceId: (r.reported_device_id as string | null) ?? null,
        reportedDeviceRevokedAt: r.device_revoked_at
          ? Date.parse(toIso(r.device_revoked_at as string | Date))
          : null,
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

  async findConsumerUserEmailById(
    userId: string,
  ): Promise<{ id: string; email: string } | null> {
    const res = await this.getPool().query(
      `SELECT id, email FROM public.users WHERE id = $1::uuid LIMIT 1`,
      [userId],
    );
    const row = res.rows[0] as { id?: string; email?: string | null } | undefined;
    if (!row?.id || !row.email) return null;
    return { id: row.id, email: row.email };
  }

  async findHostOrgOwnerEmailById(
    orgId: string,
  ): Promise<{ orgId: string; businessName: string; email: string } | null> {
    const res = await this.getPool().query(
      `SELECT o.id AS org_id, o.business_name, u.email
       FROM public.host_organizations o
       JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE o.id = $1::uuid
       LIMIT 1`,
      [orgId],
    );
    const row = res.rows[0] as
      | { org_id?: string; business_name?: string; email?: string | null }
      | undefined;
    if (!row?.org_id || !row.email) return null;
    return {
      orgId: row.org_id,
      businessName: String(row.business_name ?? "Host Organization"),
      email: row.email,
    };
  }

  async getConsumerEmailContext(userId: string): Promise<ConsoleConsumerEmailContext | null> {
    // Peer-blind query: strictly numeric unread/request counts and passkey label.
    // Never selects message bodies or peer identities.
    const res = await this.getPool().query(
      `SELECT
         u.id,
         u.email,
         u.email_verified,
         u.banned_at,
         u.ban_reason,
         COALESCE(u.strike_count, 0)::int AS strike_count,
         u.email_reminders_enabled,
         (
           SELECT count(*)::int
           FROM public.user_passkeys p
           WHERE p.user_id = u.id
         ) AS passkey_count,
         (
           SELECT p.name
           FROM public.user_passkeys p
           WHERE p.user_id = u.id
           ORDER BY p.created_at DESC
           LIMIT 1
         ) AS latest_passkey_name,
         (
           SELECT count(*)::int
           FROM public.contact_requests cr
           WHERE cr.to_user = u.id
             AND cr.status = 'pending'
         ) AS pending_request_count,
         (
           SELECT count(DISTINCT c.id)::int
           FROM public.chats c
           WHERE (
             (c.participant_a_id = u.id AND c.left_a_at IS NULL)
             OR (c.participant_b_id = u.id AND c.left_b_at IS NULL)
           )
           AND c.frozen_at IS NULL
           AND EXISTS (
             SELECT 1
             FROM public.messages m
             WHERE m.chat_id = c.id
               AND m.deleted_at IS NULL
               AND (
                 (
                   c.participant_a_id = u.id
                   AND m.sender_slot = 'b'
                   AND m.created_at > COALESCE(c.last_read_a_at, '-infinity'::timestamptz)
                 )
                 OR (
                   c.participant_b_id = u.id
                   AND m.sender_slot = 'a'
                   AND m.created_at > COALESCE(c.last_read_b_at, '-infinity'::timestamptz)
                 )
               )
           )
           AND NOT EXISTS (
             SELECT 1
             FROM public.user_blocks ub
             WHERE (
               ub.blocker_user_id = u.id
               AND ub.blocked_user_id = CASE WHEN c.participant_a_id = u.id THEN c.participant_b_id ELSE c.participant_a_id END
             )
             OR (
               ub.blocked_user_id = u.id
               AND ub.blocker_user_id = CASE WHEN c.participant_a_id = u.id THEN c.participant_b_id ELSE c.participant_a_id END
             )
           )
         ) AS unread_chat_count
       FROM public.users u
       WHERE u.id = $1::uuid
       LIMIT 1`,
      [userId],
    );
    const r = res.rows[0] as Record<string, unknown> | undefined;
    if (!r?.id || !r.email) return null;
    return {
      id: String(r.id),
      email: String(r.email),
      emailVerified: Boolean(r.email_verified),
      bannedAt: r.banned_at ? Date.parse(toIso(r.banned_at as string | Date)) : null,
      banReason: (r.ban_reason as string | null) ?? null,
      strikeCount: Number(r.strike_count ?? 0),
      passkeyCount: Number(r.passkey_count ?? 0),
      latestPasskeyName: (r.latest_passkey_name as string | null) ?? null,
      emailRemindersEnabled: r.email_reminders_enabled !== false,
      unreadChatCount: Number(r.unread_chat_count ?? 0),
      pendingRequestCount: Number(r.pending_request_count ?? 0),
    };
  }

  async getHostOrgEmailContext(orgId: string): Promise<ConsoleHostOrgEmailContext | null> {
    const res = await this.getPool().query(
      `SELECT o.id AS org_id,
              o.business_name,
              o.business_type,
              o.city,
              o.country,
              o.plan_tier,
              o.subscription_status,
              o.verification_status,
              o.verification_note,
              u.email AS owner_email,
              (SELECT count(*)::int FROM public.spaces s WHERE s.host_org_id = o.id) AS spaces_count
       FROM public.host_organizations o
       JOIN public.host_users u ON u.id = o.owner_host_user_id
       WHERE o.id = $1::uuid
       LIMIT 1`,
      [orgId],
    );
    const r = res.rows[0] as Record<string, unknown> | undefined;
    if (!r?.org_id || !r.owner_email) return null;
    return {
      orgId: String(r.org_id),
      businessName: String(r.business_name ?? "Host Organization"),
      businessType: String(r.business_type ?? "other"),
      city: (r.city as string | null) ?? null,
      country: String(r.country ?? "CH"),
      planTier: String(r.plan_tier ?? "starter"),
      subscriptionStatus: String(r.subscription_status ?? "trialing"),
      verificationStatus: (r.verification_status as HostVerificationStatusDto) ?? "unverified",
      verificationNote: (r.verification_note as string | null) ?? null,
      spacesCount: Number(r.spaces_count ?? 0),
      ownerEmail: String(r.owner_email),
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

  async listAuditLogs(input?: {
    action?: string;
    adminEmail?: string;
    limit?: number;
  }): Promise<ConsoleAuditLogDto[]> {
    const pool = this.getPool();
    const limit = Math.min(200, Math.max(1, Math.floor(input?.limit ?? 100)));
    const action = input?.action?.trim() || null;
    const adminEmail = input?.adminEmail?.trim() || null;
    const res = await pool.query(
      `SELECT id, admin_email, action, target_type, target_id, reason, metadata, created_at
       FROM public.admin_audit_logs
       WHERE ($1::text IS NULL OR action = $1)
         AND ($2::text IS NULL OR lower(admin_email) = lower($2))
       ORDER BY created_at DESC
       LIMIT $3`,
      [action, adminEmail, limit],
    );
    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      const meta =
        r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata)
          ? (r.metadata as Record<string, unknown>)
          : {};
      return {
        id: String(r.id),
        adminEmail: String(r.admin_email),
        action: String(r.action),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        reason: (r.reason as string | null) ?? null,
        metadata: meta,
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
      };
    });
  }

  async listConsumerUsers(input: {
    search?: string;
    status?: "all" | "active" | "suspended";
    limit: number;
  }): Promise<ConsoleUserItemDto[]> {
    const pool = this.getPool();
    const limit = Math.min(100, Math.max(1, Math.floor(input.limit || 50)));
    const trimmed = input.search?.trim() || null;
    const likePattern = trimmed ? `%${trimmed}%` : null;
    const status = input.status ?? "all";

    const res = await pool.query(
      `SELECT u.id, u.email, u.email_verified, u.role, u.strike_count,
              u.banned_at, u.ban_reason, u.email_reminders_enabled,
              u.last_active_at, u.created_at,
              (SELECT count(*)::int FROM public.user_passkeys p WHERE p.user_id = u.id) AS passkey_count
       FROM public.users u
       WHERE ($1::text IS NULL OR u.id::text = $1 OR u.email ILIKE $2)
         AND (
           $3::text = 'all'
           OR ($3::text = 'active' AND u.banned_at IS NULL)
           OR ($3::text = 'suspended' AND u.banned_at IS NOT NULL)
         )
       ORDER BY u.created_at DESC
       LIMIT $4`,
      [trimmed, likePattern, status, limit],
    );

    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: String(r.id),
        email: String(r.email ?? ""),
        emailVerified: Boolean(r.email_verified),
        role: r.role === "admin" ? "admin" : "user",
        strikeCount: Number(r.strike_count ?? 0),
        bannedAt: r.banned_at ? Date.parse(toIso(r.banned_at as string | Date)) : null,
        banReason: (r.ban_reason as string | null) ?? null,
        passkeyCount: Number(r.passkey_count ?? 0),
        emailRemindersEnabled: r.email_reminders_enabled !== false,
        lastActiveAt: r.last_active_at
          ? Date.parse(toIso(r.last_active_at as string | Date))
          : null,
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
      };
    });
  }

  async listDevices(input: {
    search?: string;
    filter?: ConsoleDevicesFilterDto;
    idleDays: number;
    limit: number;
  }): Promise<ConsoleDeviceItemDto[]> {
    const pool = this.getPool();
    const limit = Math.min(100, Math.max(1, Math.floor(input.limit || 50)));
    const idleDays = Math.min(365, Math.max(1, Math.floor(input.idleDays || 30)));
    const trimmed = input.search?.trim() || null;
    const likePattern = trimmed ? `%${trimmed}%` : null;
    const filter = input.filter ?? "all";

    // Strictly peer-blind: counts only, never message text or devices.label presence metadata.
    const res = await pool.query(
      `SELECT d.id,
              d.user_id,
              u.email AS user_email,
              d.platform,
              d.revoked_at,
              d.last_seen_at,
              d.created_at,
              (
                SELECT count(*)::int
                FROM public.chats c
                WHERE (c.device_a = d.id AND c.left_a_at IS NULL)
                   OR (c.device_b = d.id AND c.left_b_at IS NULL)
              ) AS active_chats_count,
              (
                SELECT count(*)::int
                FROM public.abuse_reports ar
                WHERE ar.reported_device_id = d.id
              ) AS abuse_reports_count,
              (
                SELECT count(*)::int
                FROM public.pool_checkins pc
                WHERE pc.device_id = d.id
              ) AS active_checkins_count,
              (
                SELECT count(*)::int
                FROM public.push_subscriptions ps
                WHERE ps.device_id = d.id
              ) AS push_subscriptions_count
       FROM public.devices d
       LEFT JOIN public.users u ON u.id = d.user_id
       WHERE (
         $1::text IS NULL
         OR d.id::text = $1
         OR COALESCE(d.platform, '') ILIKE $2
         OR COALESCE(u.email, '') ILIKE $2
       )
       AND (
         $3::text = 'all'
         OR ($3::text = 'anonymous' AND d.user_id IS NULL)
         OR ($3::text = 'linked' AND d.user_id IS NOT NULL)
         OR ($3::text = 'revoked' AND d.revoked_at IS NOT NULL)
         OR (
           $3::text = 'idle'
           AND d.user_id IS NULL
           AND d.last_seen_at < now() - make_interval(days => $4::int)
         )
       )
       ORDER BY d.last_seen_at DESC
       LIMIT $5`,
      [trimmed, likePattern, filter, idleDays, limit],
    );

    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: String(r.id),
        userId: (r.user_id as string | null) ?? null,
        userEmail: (r.user_email as string | null) ?? null,
        platform: (r.platform as string | null) ?? null,
        revokedAt: r.revoked_at ? Date.parse(toIso(r.revoked_at as string | Date)) : null,
        lastSeenAt: Date.parse(toIso(r.last_seen_at as string | Date)),
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
        activeChatsCount: Number(r.active_chats_count ?? 0),
        abuseReportsCount: Number(r.abuse_reports_count ?? 0),
        activeCheckinsCount: Number(r.active_checkins_count ?? 0),
        pushSubscriptionsCount: Number(r.push_subscriptions_count ?? 0),
      };
    });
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
    const client = await this.getPool().connect();
    try {
      await client.query("BEGIN");
      const devRes = await client.query(
        `SELECT id, user_id FROM public.devices WHERE id = $1::uuid LIMIT 1`,
        [input.deviceId],
      );
      const dev = devRes.rows[0] as { id?: string; user_id?: string | null } | undefined;
      if (!dev?.id) {
        await client.query("ROLLBACK");
        return { found: false, frozenChatsCount: 0 };
      }

      if (input.action === "revoke") {
        await client.query(
          `UPDATE public.devices SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1::uuid`,
          [input.deviceId],
        );
        let frozenChatsCount = 0;
        if (input.freezeChats) {
          const freezeRes = await client.query(
            `UPDATE public.chats
             SET frozen_at = COALESCE(frozen_at, now()),
                 frozen_reason = COALESCE(frozen_reason, $2)
             WHERE (device_a = $1::uuid OR device_b = $1::uuid)
               AND frozen_at IS NULL`,
            [input.deviceId, input.reason ?? "Device revoked by DropNote Console"],
          );
          frozenChatsCount = freezeRes.rowCount ?? 0;
        }
        await client.query("COMMIT");
        return { found: true, frozenChatsCount };
      }

      if (input.action === "unrevoke") {
        await client.query(
          `UPDATE public.devices SET revoked_at = NULL WHERE id = $1::uuid`,
          [input.deviceId],
        );
        await client.query("COMMIT");
        return { found: true, frozenChatsCount: 0 };
      }

      // action === "delete": strictly anonymous (unbound) devices only
      if (dev.user_id != null) {
        await client.query("ROLLBACK");
        return { found: true, cannotDeleteLinked: true, frozenChatsCount: 0 };
      }

      await client.query(
        `DELETE FROM public.messages m
         USING public.chats c
         WHERE m.chat_id = c.id
           AND (
             (c.device_a = $1::uuid AND c.participant_a_id IS NULL AND m.sender_slot = 'a')
             OR (c.device_b = $1::uuid AND c.participant_b_id IS NULL AND m.sender_slot = 'b')
           )`,
        [input.deviceId],
      );
      await client.query(
        `UPDATE public.chats
         SET left_a_at = COALESCE(left_a_at, now()),
             device_a = NULL,
             anon_token_a = NULL
         WHERE device_a = $1::uuid AND participant_a_id IS NULL`,
        [input.deviceId],
      );
      await client.query(
        `UPDATE public.chats
         SET left_b_at = COALESCE(left_b_at, now()),
             device_b = NULL,
             anon_token_b = NULL
         WHERE device_b = $1::uuid AND participant_b_id IS NULL`,
        [input.deviceId],
      );
      await client.query(
        `DELETE FROM public.chats
         WHERE (left_a_at IS NOT NULL AND left_b_at IS NOT NULL)
            OR (device_a IS NULL AND participant_a_id IS NULL AND device_b IS NULL AND participant_b_id IS NULL)`,
      );
      await client.query(
        `DELETE FROM public.qr_codes WHERE owner_device_id = $1::uuid AND owner_id IS NULL`,
        [input.deviceId],
      );
      await client.query(
        `DELETE FROM public.contact_requests WHERE from_device = $1::uuid OR to_device = $1::uuid`,
        [input.deviceId],
      );
      await client.query(`DELETE FROM public.pool_checkins WHERE device_id = $1::uuid`, [
        input.deviceId,
      ]);
      await client.query(`DELETE FROM public.push_subscriptions WHERE device_id = $1::uuid`, [
        input.deviceId,
      ]);
      await client.query(`DELETE FROM public.device_challenges WHERE device_id = $1::uuid`, [
        input.deviceId,
      ]);
      await client.query(
        `DELETE FROM public.pairing_codes WHERE source_device = $1::uuid`,
        [input.deviceId],
      );
      await client.query(
        `DELETE FROM public.devices WHERE id = $1::uuid AND user_id IS NULL`,
        [input.deviceId],
      );
      await client.query("COMMIT");
      return { found: true, frozenChatsCount: 0 };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async cleanupIdleAnonymousDevices(input: {
    idleDays: number;
    dryRun: boolean;
  }): Promise<number> {
    const idleDays = Math.min(365, Math.max(1, Math.floor(input.idleDays || 30)));
    const client = await this.getPool().connect();
    try {
      if (input.dryRun) {
        await client.query("BEGIN");
        const res = await client.query(
          `SELECT public.cleanup_expired_anonymous_devices(NULL, NULL, true, $1::int) AS deleted`,
          [idleDays],
        );
        await client.query("ROLLBACK");
        return Number((res.rows[0] as { deleted?: number } | undefined)?.deleted ?? 0);
      }
      const res = await client.query(
        `SELECT public.cleanup_expired_anonymous_devices(NULL, NULL, true, $1::int) AS deleted`,
        [idleDays],
      );
      return Number((res.rows[0] as { deleted?: number } | undefined)?.deleted ?? 0);
    } catch (err) {
      if (input.dryRun) {
        await client.query("ROLLBACK").catch(() => {});
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async listOperators(): Promise<ConsoleOperatorRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT cu.id, cu.email, cu.role, cu.banned_at, cu.created_at,
              (SELECT count(*)::int FROM public.console_passkeys p WHERE p.user_id = cu.id) AS passkey_count
       FROM public.console_users cu
       ORDER BY cu.created_at ASC
       LIMIT 100`,
    );
    return res.rows.map((raw) => {
      const r = raw as Record<string, unknown>;
      return {
        id: String(r.id),
        email: String(r.email),
        role: (r.role === "super_admin" ? "super_admin" : "moderator") as ConsoleAdminRoleDto,
        bannedAt: r.banned_at ? Date.parse(toIso(r.banned_at as string | Date)) : null,
        passkeyCount: Number(r.passkey_count ?? 0),
        createdAt: Date.parse(toIso(r.created_at as string | Date)),
      };
    });
  }

  async upsertOperator(input: {
    email: string;
    emailHmac: string;
    role: ConsoleAdminRoleDto;
    banned?: boolean;
    reason?: string | null;
  }): Promise<ConsoleOperatorRow> {
    const pool = this.getPool();
    const shouldUpdateBan = input.banned !== undefined;
    const res = await pool.query(
      `INSERT INTO public.console_users (email, email_hmac, role, banned_at, ban_reason)
       VALUES (
         $1,
         $2,
         $3,
         CASE WHEN $4::boolean IS TRUE THEN now() ELSE NULL END,
         CASE WHEN $4::boolean IS TRUE THEN $5::text ELSE NULL END
       )
       ON CONFLICT (email) DO UPDATE SET
         role = EXCLUDED.role,
         email_hmac = COALESCE(public.console_users.email_hmac, EXCLUDED.email_hmac),
         banned_at = CASE
           WHEN $6::boolean IS FALSE THEN public.console_users.banned_at
           WHEN $4::boolean IS TRUE THEN COALESCE(public.console_users.banned_at, now())
           ELSE NULL
         END,
         ban_reason = CASE
           WHEN $6::boolean IS FALSE THEN public.console_users.ban_reason
           WHEN $4::boolean IS TRUE THEN COALESCE($5::text, public.console_users.ban_reason)
           ELSE NULL
         END
       RETURNING id, email, role, banned_at, created_at,
         (SELECT count(*)::int FROM public.console_passkeys p WHERE p.user_id = console_users.id) AS passkey_count`,
      [
        input.email,
        input.emailHmac,
        input.role,
        Boolean(input.banned),
        input.reason ?? null,
        shouldUpdateBan,
      ],
    );
    const r = res.rows[0] as Record<string, unknown>;
    if (input.banned === true) {
      await pool.query(`DELETE FROM public.console_sessions WHERE user_id = $1::uuid`, [
        String(r.id),
      ]);
    }
    return {
      id: String(r.id),
      email: String(r.email),
      role: (r.role === "super_admin" ? "super_admin" : "moderator") as ConsoleAdminRoleDto,
      bannedAt: r.banned_at ? Date.parse(toIso(r.banned_at as string | Date)) : null,
      passkeyCount: Number(r.passkey_count ?? 0),
      createdAt: Date.parse(toIso(r.created_at as string | Date)),
    };
  }
}
