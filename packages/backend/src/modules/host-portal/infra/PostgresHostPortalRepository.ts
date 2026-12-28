import type {
  HostBusinessTypeDto,
  HostOrgUpsertInput,
  HostPlanTierDto,
  HostSubscriptionStatusDto,
  HostVerificationStatusDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { ConflictError, InternalError } from "../../../kernel/errors";
import type { RadarSpaceOfferRow, RadarSpaceRecord } from "../../radar";
import type {
  HostOrganizationRow,
  HostPortalRepository,
} from "../ports/HostPortalRepository";

function toIso(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

function mapOrgRow(r: Record<string, unknown>): HostOrganizationRow {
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

function mapSpaceRow(r: Record<string, unknown>): RadarSpaceRecord {
  return {
    id: String(r.id),
    short_id: String(r.short_id),
    name: String(r.name),
    category: (r.category as string | null) ?? null,
    description: (r.description as string | null) ?? null,
    host_id: (r.host_id as string | null) ?? null,
    host_device_id: (r.host_device_id as string | null) ?? null,
    host_org_id: (r.host_org_id as string | null) ?? null,
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
    radius_m: r.radius_m != null ? Number(r.radius_m) : null,
    discoverable_on_map: r.discoverable_on_map as boolean | null,
    require_preapproval: r.require_preapproval as boolean | null,
    feed_paused: r.feed_paused as boolean | null,
    checkin_ttl_minutes: r.checkin_ttl_minutes != null ? Number(r.checkin_ttl_minutes) : null,
    last_cleared_at: r.last_cleared_at ? toIso(r.last_cleared_at as string | Date) : null,
    active: r.active as boolean | null,
    ends_at: r.ends_at ? toIso(r.ends_at as string | Date) : null,
    created_at: toIso(r.created_at as string | Date),
  };
}

function mapOfferRow(r: Record<string, unknown>): RadarSpaceOfferRow {
  return {
    id: String(r.id),
    space_id: String(r.space_id),
    title: String(r.title),
    discount_label: String(r.discount_label),
    code: String(r.code),
    terms: String(r.terms),
    active: (r.active as boolean | null) ?? true,
    trigger_type: (r.trigger_type as string | null) ?? "pair_match",
    max_redemptions: r.max_redemptions != null ? Number(r.max_redemptions) : null,
    expires_at: r.expires_at ? toIso(r.expires_at as string | Date) : null,
    redemptions_count: r.redemptions_count != null ? Number(r.redemptions_count) : 0,
  };
}

const SPACE_COLS = `
  id, short_id, name, category, description, host_id, host_device_id, host_org_id,
  lat, lng, radius_m, discoverable_on_map, require_preapproval, feed_paused,
  checkin_ttl_minutes, last_cleared_at, active, ends_at, created_at
`;

export class PostgresHostPortalRepository implements HostPortalRepository {
  constructor(private readonly getPool: () => Pool) {}

  async findOrgByHostUserId(hostUserId: string): Promise<HostOrganizationRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT * FROM public.host_organizations WHERE owner_host_user_id = $1::uuid LIMIT 1`,
      [hostUserId],
    );
    return res.rows[0] ? mapOrgRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async upsertOrg(hostUserId: string, input: HostOrgUpsertInput): Promise<HostOrganizationRow> {
    const pool = this.getPool();
    const res = await pool.query(
      `INSERT INTO public.host_organizations (
         owner_host_user_id, business_name, business_type, address_line, city, country,
         website_url, contact_phone, tax_or_reg_id, plan_tier, pos_provider, erp_external_ref
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (owner_host_user_id) DO UPDATE SET
         business_name = EXCLUDED.business_name,
         business_type = EXCLUDED.business_type,
         address_line = EXCLUDED.address_line,
         city = EXCLUDED.city,
         country = EXCLUDED.country,
         website_url = EXCLUDED.website_url,
         contact_phone = EXCLUDED.contact_phone,
         tax_or_reg_id = EXCLUDED.tax_or_reg_id,
         plan_tier = COALESCE($10, public.host_organizations.plan_tier),
         pos_provider = EXCLUDED.pos_provider,
         erp_external_ref = EXCLUDED.erp_external_ref
       RETURNING *`,
      [
        hostUserId,
        input.businessName.trim(),
        input.businessType,
        input.addressLine?.trim() || null,
        input.city?.trim() || null,
        (input.country ?? "CH").toUpperCase(),
        input.websiteUrl ?? null,
        input.contactPhone?.trim() || null,
        input.taxOrRegId?.trim() || null,
        input.planTier ?? "starter",
        input.posProvider?.trim() || null,
        input.erpExternalRef?.trim() || null,
      ],
    );
    if (!res.rows[0]) throw new InternalError("Could not save organization profile.");
    return mapOrgRow(res.rows[0] as Record<string, unknown>);
  }

  async listOrgSpaces(orgId: string): Promise<RadarSpaceRecord[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ${SPACE_COLS}
       FROM public.spaces
       WHERE host_org_id = $1::uuid
       ORDER BY created_at DESC
       LIMIT 100`,
      [orgId],
    );
    return res.rows.map((r) => mapSpaceRow(r as Record<string, unknown>));
  }

  async findOrgSpaceByShortId(orgId: string, shortId: string): Promise<RadarSpaceRecord | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ${SPACE_COLS}
       FROM public.spaces
       WHERE host_org_id = $1::uuid
         AND lower(short_id) = lower($2)
       LIMIT 1`,
      [orgId, shortId.trim()],
    );
    return res.rows[0] ? mapSpaceRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async createOrgSpace(input: {
    orgId: string;
    hostPortalUserId: string;
    shortId: string;
    name: string;
    category: HostBusinessTypeDto;
    description: string;
    lat: number | null;
    lng: number | null;
    radiusM: number;
    discoverableOnMap: boolean;
    requirePreapproval: boolean;
    checkinTtlMinutes: number;
    endsAt: string | null;
  }): Promise<RadarSpaceRecord> {
    const pool = this.getPool();
    try {
      const res = await pool.query(
        `INSERT INTO public.spaces (
           short_id, name, category, description, host_org_id, host_portal_user_id,
           lat, lng, radius_m, discoverable_on_map, require_preapproval,
           checkin_ttl_minutes, active, ends_at
         ) VALUES ($1, $2, $3, $4, $5::uuid, $6::uuid, $7, $8, $9, $10, $11, $12, true, $13::timestamptz)
         RETURNING ${SPACE_COLS}`,
        [
          input.shortId.trim().toLowerCase(),
          input.name,
          input.category,
          input.description,
          input.orgId,
          input.hostPortalUserId,
          input.lat,
          input.lng,
          input.radiusM,
          input.discoverableOnMap,
          input.requirePreapproval,
          input.checkinTtlMinutes,
          input.endsAt,
        ],
      );
      if (!res.rows[0]) throw new InternalError("Could not create venue Space.");
      return mapSpaceRow(res.rows[0] as Record<string, unknown>);
    } catch (err) {
      const code = (err as { code?: string } | undefined)?.code;
      if (code === "23505") {
        throw new ConflictError("That space code is already taken.");
      }
      throw err;
    }
  }

  async updateSpaceSettings(
    spaceId: string,
    patch: {
      name?: string;
      category?: HostBusinessTypeDto;
      description?: string;
      lat?: number | null;
      lng?: number | null;
      radius_m?: number;
      discoverable_on_map?: boolean;
      require_preapproval?: boolean;
      feed_paused?: boolean;
      checkin_ttl_minutes?: number;
      ends_at?: string | null;
    },
  ): Promise<RadarSpaceRecord | null> {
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

    if (sets.length === 0) {
      const current = await pool.query(`SELECT ${SPACE_COLS} FROM public.spaces WHERE id = $1::uuid`, [
        spaceId,
      ]);
      return current.rows[0] ? mapSpaceRow(current.rows[0] as Record<string, unknown>) : null;
    }

    const res = await pool.query(
      `UPDATE public.spaces SET ${sets.join(", ")} WHERE id = $1::uuid RETURNING ${SPACE_COLS}`,
      vals,
    );
    return res.rows[0] ? mapSpaceRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async setSpaceActive(spaceId: string, active: boolean): Promise<void> {
    const pool = this.getPool();
    await pool.query(`UPDATE public.spaces SET active = $2 WHERE id = $1::uuid`, [spaceId, active]);
  }

  async clearSpace(
    spaceId: string,
    nowIso: string,
  ): Promise<{ clearedCheckins: number; clearedPosts: number }> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const checkinsRes = await client.query(
        `DELETE FROM public.pool_checkins WHERE space_id = $1::uuid`,
        [spaceId],
      );
      const postsRes = await client.query(
        `DELETE FROM public.space_posts WHERE space_id = $1::uuid`,
        [spaceId],
      );
      await client.query(`UPDATE public.spaces SET last_cleared_at = $2::timestamptz WHERE id = $1::uuid`, [
        spaceId,
        nowIso,
      ]);
      await client.query("COMMIT");
      return {
        clearedCheckins: checkinsRes.rowCount ?? 0,
        clearedPosts: postsRes.rowCount ?? 0,
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteSpace(spaceId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(`DELETE FROM public.spaces WHERE id = $1::uuid`, [spaceId]);
  }

  async findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>> {
    const map = new Map<string, RadarSpaceOfferRow[]>();
    if (spaceIds.length === 0) return map;
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT id, space_id, title, discount_label, code, terms, active, trigger_type,
              max_redemptions, expires_at, redemptions_count
       FROM public.space_offers
       WHERE space_id = ANY($1::uuid[])
       ORDER BY created_at ASC`,
      [spaceIds],
    );
    for (const row of res.rows as Array<Record<string, unknown>>) {
      const offer = mapOfferRow(row);
      const list = map.get(offer.space_id);
      if (list) list.push(offer);
      else map.set(offer.space_id, [offer]);
    }
    return map;
  }

  async countLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    nowIso: string,
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (spaceIds.length === 0) return map;
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT space_id, count(DISTINCT COALESCE(user_id::text, visitor_key))::int AS cnt
       FROM public.pool_checkins
       WHERE space_id = ANY($1::uuid[])
         AND paused_at IS NULL
         AND last_seen_at >= $2::timestamptz
         AND (expires_at IS NULL OR expires_at > $3::timestamptz)
       GROUP BY space_id`,
      [spaceIds, sinceIso, nowIso],
    );
    for (const row of res.rows as Array<{ space_id: string; cnt: number }>) {
      map.set(row.space_id, Number(row.cnt ?? 0));
    }
    return map;
  }

  async upsertOffer(spaceId: string, offer: PoolOfferInputDto): Promise<RadarSpaceOfferRow> {
    const pool = this.getPool();
    if (offer.id) {
      const upd = await pool.query(
        `UPDATE public.space_offers
         SET title = $3,
             discount_label = $4,
             code = $5,
             terms = $6,
             active = $7,
             trigger_type = $8,
             max_redemptions = $9,
             expires_at = $10::timestamptz
         WHERE id = $1::uuid AND space_id = $2::uuid
         RETURNING id, space_id, title, discount_label, code, terms, active, trigger_type,
                   max_redemptions, expires_at, redemptions_count`,
        [
          offer.id,
          spaceId,
          offer.title,
          offer.discountLabel,
          offer.code.toUpperCase(),
          offer.terms,
          offer.active,
          offer.triggerType ?? "pair_match",
          offer.maxRedemptions ?? null,
          offer.expiresAt ?? null,
        ],
      );
      if (upd.rows[0]) {
        return mapOfferRow(upd.rows[0] as Record<string, unknown>);
      }
    }

    const ins = await pool.query(
      `INSERT INTO public.space_offers (
         space_id, title, discount_label, code, terms, active, trigger_type,
         max_redemptions, expires_at
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
       RETURNING id, space_id, title, discount_label, code, terms, active, trigger_type,
                 max_redemptions, expires_at, redemptions_count`,
      [
        spaceId,
        offer.title,
        offer.discountLabel,
        offer.code.toUpperCase(),
        offer.terms,
        offer.active,
        offer.triggerType ?? "pair_match",
        offer.maxRedemptions ?? null,
        offer.expiresAt ?? null,
      ],
    );
    if (!ins.rows[0]) throw new InternalError("Could not save offer.");
    return mapOfferRow(ins.rows[0] as Record<string, unknown>);
  }

  async deleteOffer(spaceId: string, offerId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(
      `DELETE FROM public.space_offers WHERE id = $1::uuid AND space_id = $2::uuid`,
      [offerId, spaceId],
    );
  }
}
