import type {
  ChatRealtimeMessage,
  GenderOptionDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { ConflictError, InternalError } from "../../../kernel/errors";
import { isUniqueViolation, isValidUuid, toIso, toIsoOrNull, toNumber } from "../../../kernel/pgHelpers";
import type {
  OpenCheckinGeoBounds,
  RadarChatSummary,
  RadarCheckinRow,
  RadarCheckinUpsertInput,
  RadarProfileSummary,
  RadarRepository,
  RadarSpaceOfferRow,
  RadarSpaceRecord,
} from "../ports/RadarRepository";

export interface PostgresRadarRepositoryDeps {
  getPool: () => Pool;
  cleanupPoolArtifacts: (spaceId: string, shortId?: string) => Promise<{ checkedOutCount: number }>;
  acceptRequest: (requestId: string) => Promise<string>;
}

const SPACE_SELECT_COLS =
  "id, short_id, name, category, description, host_id, host_device_id, host_org_id, lat, lng, radius_m, discoverable_on_map, require_preapproval, feed_paused, checkin_ttl_minutes, last_cleared_at, active, ends_at, created_at";

const OFFER_SELECT_COLS =
  "id, space_id, title, discount_label, code, terms, active, trigger_type, max_redemptions, expires_at, redemptions_count";

function mapPgSpaceRow(r: Record<string, unknown>): RadarSpaceRecord {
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
    last_cleared_at: toIsoOrNull(r.last_cleared_at as string | Date | null),
    active: r.active as boolean | null,
    ends_at: toIsoOrNull(r.ends_at as string | Date | null),
    created_at: toIsoOrNull(r.created_at as string | Date | null) ?? new Date().toISOString(),
  };
}

function mapOfferRow(r: Record<string, any>): RadarSpaceOfferRow {
  return {
    ...r,
    max_redemptions: r.max_redemptions != null ? Number(r.max_redemptions) : null,
    redemptions_count: toNumber(r.redemptions_count, 0),
    expires_at: toIsoOrNull(r.expires_at),
  } as RadarSpaceOfferRow;
}

function mapCheckinRow(r: Record<string, any>): RadarCheckinRow {
  return {
    ...r,
    last_seen_at: toIso(r.last_seen_at),
    paused_at: toIsoOrNull(r.paused_at),
    expires_at: toIsoOrNull(r.expires_at),
    verified_qr_at: toIsoOrNull(r.verified_qr_at),
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
  } as RadarCheckinRow;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

export class PostgresRadarRepository implements RadarRepository {
  constructor(private readonly deps: PostgresRadarRepositoryDeps) {}

  async isUserRadarEnabled(userId: string): Promise<boolean> {
    if (!isValidUuid(userId)) return false;
    const res = await this.deps
      .getPool()
      .query(`SELECT radar_enabled FROM public.users WHERE id = $1::uuid LIMIT 1`, [userId]);
    return Boolean((res.rows[0] as { radar_enabled?: boolean } | undefined)?.radar_enabled);
  }

  async ensureOpenSpace(): Promise<RadarSpaceRecord | null> {
    const pool = this.deps.getPool();
    await pool.query(
      `INSERT INTO public.spaces (short_id, name, category, description, active)
       VALUES ('open', 'Nearby · Open', 'other', 'Everyone nearby with presence switched on.', true)
       ON CONFLICT (short_id) DO NOTHING`,
    );
    const res = await pool.query(
      `SELECT ${SPACE_SELECT_COLS} FROM public.spaces WHERE short_id = 'open' LIMIT 1`,
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    return row ? mapPgSpaceRow(row) : null;
  }

  async findSpacesByShortIds(shortIds: string[]): Promise<RadarSpaceRecord[]> {
    if (shortIds.length === 0) return [];
    const res = await this.deps
      .getPool()
      .query(`SELECT ${SPACE_SELECT_COLS} FROM public.spaces WHERE short_id = ANY($1::text[])`, [
        shortIds,
      ]);
    return res.rows.map((r) => mapPgSpaceRow(r as Record<string, unknown>));
  }

  async findSpaceByShortId(shortId: string): Promise<RadarSpaceRecord | null> {
    const res = await this.deps
      .getPool()
      .query(`SELECT ${SPACE_SELECT_COLS} FROM public.spaces WHERE short_id = $1 LIMIT 1`, [
        shortId,
      ]);
    const row = res.rows[0] as Record<string, unknown> | undefined;
    return row ? mapPgSpaceRow(row) : null;
  }

  async findSpaceByShortIdIlike(shortId: string): Promise<RadarSpaceRecord | null> {
    const res = await this.deps
      .getPool()
      .query(
        `SELECT ${SPACE_SELECT_COLS} FROM public.spaces WHERE lower(short_id) = lower($1) LIMIT 1`,
        [shortId.trim()],
      );
    return res.rows[0] ? mapPgSpaceRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async findHostedSpaces(userId: string, deviceId: string | null): Promise<RadarSpaceRecord[]> {
    const pool = this.deps.getPool();
    const byId = new Map<string, RadarSpaceRecord>();

    const userRes = await pool.query(
      `SELECT ${SPACE_SELECT_COLS} FROM public.spaces
       WHERE host_id = $1::uuid
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId],
    );
    for (const r of userRes.rows) {
      const s = mapPgSpaceRow(r as Record<string, unknown>);
      byId.set(s.id, s);
    }

    if (isValidUuid(deviceId)) {
      const devRes = await pool.query(
        `SELECT ${SPACE_SELECT_COLS} FROM public.spaces
         WHERE host_id IS NULL AND host_device_id = $1::uuid
         LIMIT 50`,
        [deviceId],
      );
      for (const r of devRes.rows) {
        const s = mapPgSpaceRow(r as Record<string, unknown>);
        byId.set(s.id, s);
      }
    }

    return Array.from(byId.values());
  }

  async findVerifiedHostOrgIds(orgIds: string[]): Promise<Set<string>> {
    const out = new Set<string>();
    const valid = orgIds.filter(isValidUuid);
    if (valid.length === 0) return out;
    const res = await this.deps.getPool().query(
      `SELECT id FROM public.host_organizations
       WHERE id = ANY($1::uuid[]) AND verification_status = 'verified'`,
      [valid],
    );
    for (const row of res.rows as Array<{ id?: string }>) {
      if (row.id) out.add(row.id);
    }
    return out;
  }

  async findDiscoverableActiveSpaces(bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }): Promise<RadarSpaceRecord[]> {
    const params: unknown[] = [];
    let boundsClause = "";
    if (bounds) {
      params.push(bounds.minLat, bounds.maxLat, bounds.minLng, bounds.maxLng);
      boundsClause = `AND lat BETWEEN $1 AND $2 AND lng BETWEEN $3 AND $4`;
    }
    const res = await this.deps.getPool().query(
      `SELECT ${SPACE_SELECT_COLS}
       FROM public.spaces
       WHERE active = true
         AND COALESCE(discoverable_on_map, true) = true
         AND short_id <> 'open'
         AND lat IS NOT NULL
         AND lng IS NOT NULL
         ${boundsClause}
       ORDER BY created_at DESC
       LIMIT 300`,
      params,
    );
    return res.rows.map((r) => mapPgSpaceRow(r as Record<string, unknown>));
  }

  async createSpace(input: {
    short_id: string;
    name: string;
    category: string;
    description: string;
    host_id: string;
    host_device_id: string | null;
    lat: number | null;
    lng: number | null;
    radius_m: number;
    discoverable_on_map: boolean;
    require_preapproval: boolean;
    checkin_ttl_minutes: number;
    ends_at: string | null;
  }): Promise<RadarSpaceRecord> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.spaces (
           short_id, name, category, description, host_id, host_device_id,
           lat, lng, radius_m, discoverable_on_map, require_preapproval,
           checkin_ttl_minutes, ends_at, active
         )
         VALUES ($1,$2,$3,$4,$5::uuid,$6::uuid,$7,$8,$9,$10,$11,$12,$13::timestamptz,true)
         RETURNING ${SPACE_SELECT_COLS}`,
        [
          input.short_id.trim().toLowerCase(),
          input.name,
          input.category,
          input.description,
          input.host_id,
          input.host_device_id,
          input.lat,
          input.lng,
          input.radius_m,
          input.discoverable_on_map,
          input.require_preapproval,
          input.checkin_ttl_minutes,
          input.ends_at,
        ],
      );
      const row = res.rows[0] as Record<string, unknown> | undefined;
      if (!row) throw new InternalError("Could not create hosted space.");
      return mapPgSpaceRow(row);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError("That space code is already taken.");
      }
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not create hosted space.");
    }
  }

  async setSpaceActive(spaceId: string, active: boolean): Promise<void> {
    await this.deps
      .getPool()
      .query(`UPDATE public.spaces SET active = $2 WHERE id = $1::uuid`, [spaceId, active]);
  }

  async updateSpaceSettings(
    spaceId: string,
    patch: {
      discoverable_on_map?: boolean;
      require_preapproval?: boolean;
      feed_paused?: boolean;
      checkin_ttl_minutes?: number;
      ends_at?: string | null;
    },
  ): Promise<RadarSpaceRecord | null> {
    const sets: string[] = [];
    const params: unknown[] = [spaceId];

    if (patch.discoverable_on_map !== undefined) {
      params.push(patch.discoverable_on_map);
      sets.push(`discoverable_on_map = $${params.length}`);
    }
    if (patch.require_preapproval !== undefined) {
      params.push(patch.require_preapproval);
      sets.push(`require_preapproval = $${params.length}`);
    }
    if (patch.feed_paused !== undefined) {
      params.push(patch.feed_paused);
      sets.push(`feed_paused = $${params.length}`);
    }
    if (patch.checkin_ttl_minutes !== undefined) {
      params.push(patch.checkin_ttl_minutes);
      sets.push(`checkin_ttl_minutes = $${params.length}`);
    }
    if (patch.ends_at !== undefined) {
      params.push(patch.ends_at);
      sets.push(`ends_at = $${params.length}::timestamptz`);
    }

    if (sets.length === 0) {
      const res = await this.deps
        .getPool()
        .query(`SELECT ${SPACE_SELECT_COLS} FROM public.spaces WHERE id = $1::uuid LIMIT 1`, [
          spaceId,
        ]);
      return res.rows[0] ? mapPgSpaceRow(res.rows[0] as Record<string, unknown>) : null;
    }

    try {
      const res = await this.deps.getPool().query(
        `UPDATE public.spaces SET ${sets.join(", ")} WHERE id = $1::uuid RETURNING ${SPACE_SELECT_COLS}`,
        params,
      );
      return res.rows[0] ? mapPgSpaceRow(res.rows[0] as Record<string, unknown>) : null;
    } catch {
      throw new InternalError("Could not update space settings.");
    }
  }

  async setSpaceLastCleared(spaceId: string, clearedAtIso: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`UPDATE public.spaces SET last_cleared_at = $2::timestamptz WHERE id = $1::uuid`, [
        spaceId,
        clearedAtIso,
      ]);
  }

  async deleteSpaceArtifacts(
    spaceId: string,
    shortId: string,
  ): Promise<{ checkedOutCount: number }> {
    return this.deps.cleanupPoolArtifacts(spaceId, shortId);
  }

  async findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow>> {
    const listMap = await this.findOffersListBySpaceIds(spaceIds);
    const map = new Map<string, RadarSpaceOfferRow>();
    for (const [spaceId, list] of listMap.entries()) {
      const preferred =
        list.find((o) => o.active && o.trigger_type === "pair_match") ??
        list.find((o) => o.active) ??
        list[0];
      if (preferred) map.set(spaceId, preferred);
    }
    return map;
  }

  async findOffersListBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>> {
    const map = new Map<string, RadarSpaceOfferRow[]>();
    const valid = spaceIds.filter(isValidUuid);
    if (valid.length === 0) return map;

    const res = await this.deps.getPool().query(
      `SELECT ${OFFER_SELECT_COLS}
       FROM public.space_offers
       WHERE space_id = ANY($1::uuid[])
       ORDER BY created_at ASC`,
      [valid],
    );

    for (const raw of res.rows as Array<Record<string, any>>) {
      const o = mapOfferRow(raw);
      const existing = map.get(o.space_id);
      if (existing) existing.push(o);
      else map.set(o.space_id, [o]);
    }
    return map;
  }

  async findOffersListBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow[]> {
    const res = await this.deps.getPool().query(
      `SELECT ${OFFER_SELECT_COLS}
       FROM public.space_offers
       WHERE space_id = $1::uuid
       ORDER BY created_at ASC`,
      [spaceId],
    );
    return (res.rows as Array<Record<string, any>>).map(mapOfferRow);
  }

  async findOfferBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow | null> {
    const offers = await this.findOffersListBySpaceId(spaceId);
    return (
      offers.find((o) => o.active && o.trigger_type === "pair_match") ??
      offers.find((o) => o.active) ??
      offers[0] ??
      null
    );
  }

  async findOfferById(offerId: string): Promise<RadarSpaceOfferRow | null> {
    if (!isValidUuid(offerId)) return null;
    const res = await this.deps
      .getPool()
      .query(`SELECT ${OFFER_SELECT_COLS} FROM public.space_offers WHERE id = $1::uuid LIMIT 1`, [
        offerId,
      ]);
    const row = res.rows[0] as Record<string, any> | undefined;
    return row ? mapOfferRow(row) : null;
  }

  async upsertSpaceOffer(
    spaceId: string,
    offer: PoolOfferInputDto,
    options?: { replacePrimary?: boolean },
  ): Promise<RadarSpaceOfferRow | null> {
    const pool = this.deps.getPool();
    const code = offer.code.toUpperCase();
    const triggerType = offer.triggerType ?? "pair_match";
    const maxRedemptions = offer.maxRedemptions ?? null;
    const expiresAt = offer.expiresAt ?? null;

    if (offer.id && isValidUuid(offer.id)) {
      const upd = await pool.query(
        `UPDATE public.space_offers
         SET title = $3, discount_label = $4, code = $5, terms = $6, active = $7,
             trigger_type = $8, max_redemptions = $9, expires_at = $10::timestamptz
         WHERE id = $1::uuid AND space_id = $2::uuid
         RETURNING ${OFFER_SELECT_COLS}`,
        [
          offer.id,
          spaceId,
          offer.title,
          offer.discountLabel,
          code,
          offer.terms,
          offer.active,
          triggerType,
          maxRedemptions,
          expiresAt,
        ],
      );
      if (upd.rows[0]) return mapOfferRow(upd.rows[0] as Record<string, any>);
    }

    if (!offer.id && options?.replacePrimary === true) {
      const existing = await pool.query(
        `SELECT id FROM public.space_offers WHERE space_id = $1::uuid AND trigger_type = $2 LIMIT 1`,
        [spaceId, triggerType],
      );
      const existingId = existing.rows[0]?.id as string | undefined;
      if (existingId) {
        const upd = await pool.query(
          `UPDATE public.space_offers
           SET title = $2, discount_label = $3, code = $4, terms = $5, active = $6,
               trigger_type = $7, max_redemptions = $8, expires_at = $9::timestamptz
           WHERE id = $1::uuid
           RETURNING ${OFFER_SELECT_COLS}`,
          [
            existingId,
            offer.title,
            offer.discountLabel,
            code,
            offer.terms,
            offer.active,
            triggerType,
            maxRedemptions,
            expiresAt,
          ],
        );
        return upd.rows[0] ? mapOfferRow(upd.rows[0] as Record<string, any>) : null;
      }
    }

    try {
      const ins = await pool.query(
        `INSERT INTO public.space_offers (
           space_id, title, discount_label, code, terms, active,
           trigger_type, max_redemptions, expires_at
         )
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
         RETURNING ${OFFER_SELECT_COLS}`,
        [
          spaceId,
          offer.title,
          offer.discountLabel,
          code,
          offer.terms,
          offer.active,
          triggerType,
          maxRedemptions,
          expiresAt,
        ],
      );
      return ins.rows[0] ? mapOfferRow(ins.rows[0] as Record<string, any>) : null;
    } catch {
      return null;
    }
  }

  async deleteSpaceOffer(spaceId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.space_offers WHERE space_id = $1::uuid`, [spaceId]);
  }

  async deleteSpaceOfferById(spaceId: string, offerId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.space_offers WHERE space_id = $1::uuid AND id = $2::uuid`, [
        spaceId,
        offerId,
      ]);
  }

  async findOfferRedemption(offerId: string, contextKey: string): Promise<boolean> {
    const res = await this.deps.getPool().query(
      `SELECT id FROM public.offer_redemptions WHERE offer_id = $1::uuid AND context_key = $2 LIMIT 1`,
      [offerId, contextKey],
    );
    return res.rows.length > 0;
  }

  async insertOfferRedemption(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<boolean> {
    try {
      await this.deps.getPool().query(
        `INSERT INTO public.offer_redemptions (offer_id, space_id, context_key, redeemed_by_device, redeemed_by_user)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid)`,
        [
          input.offer_id,
          input.space_id,
          input.context_key,
          input.redeemed_by_device,
          input.redeemed_by_user,
        ],
      );
      return true;
    } catch {
      return false;
    }
  }

  async updateOfferRedemptionsCount(offerId: string, nextCount: number): Promise<void> {
    await this.deps
      .getPool()
      .query(`UPDATE public.space_offers SET redemptions_count = $2 WHERE id = $1::uuid`, [
        offerId,
        nextCount,
      ]);
  }

  async redeemOfferAtomic(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<{ alreadyRedeemed: boolean; redemptions: number }> {
    try {
      const res = await this.deps.getPool().query(
        `SELECT * FROM public.redeem_space_offer_atomic($1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid)`,
        [
          input.offer_id,
          input.space_id,
          input.context_key,
          input.redeemed_by_device,
          input.redeemed_by_user,
        ],
      );
      const row = res.rows[0] as { already_redeemed: boolean; redemptions: number } | undefined;
      if (!row) throw new InternalError("Could not redeem offer right now.");
      return {
        alreadyRedeemed: Boolean(row.already_redeemed),
        redemptions: toNumber(row.redemptions, 0),
      };
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not redeem offer right now.");
    }
  }

  async findUserCheckin(spaceId: string, userId: string): Promise<RadarCheckinRow | null> {
    const res = await this.deps.getPool().query(
      `SELECT space_id, visitor_key, device_id, user_id, last_seen_at, paused_at, expires_at, verified_qr_at, lat, lng
       FROM public.pool_checkins
       WHERE space_id = $1::uuid AND user_id = $2::uuid
       ORDER BY last_seen_at DESC
       LIMIT 1`,
      [spaceId, userId],
    );
    return res.rows[0] ? mapCheckinRow(res.rows[0] as Record<string, any>) : null;
  }

  async findUserCheckinsBySpaceIds(
    spaceIds: string[],
    userId: string,
  ): Promise<Map<string, RadarCheckinRow>> {
    const out = new Map<string, RadarCheckinRow>();
    const valid = spaceIds.filter(isValidUuid);
    if (valid.length === 0 || !isValidUuid(userId)) return out;
    const res = await this.deps.getPool().query(
      `SELECT space_id, visitor_key, device_id, user_id, last_seen_at, paused_at, expires_at, verified_qr_at, lat, lng
       FROM public.pool_checkins
       WHERE space_id = ANY($1::uuid[]) AND user_id = $2::uuid
       ORDER BY last_seen_at DESC`,
      [valid, userId],
    );
    for (const raw of res.rows as Array<Record<string, any>>) {
      const row = mapCheckinRow(raw);
      if (!out.has(row.space_id)) {
        out.set(row.space_id, row);
      }
    }
    return out;
  }

  async upsertCheckin(input: RadarCheckinUpsertInput): Promise<void> {
    await this.deps.getPool().query(
      `INSERT INTO public.pool_checkins (
         space_id, visitor_key, device_id, user_id,
         last_seen_at, paused_at, expires_at, verified_qr_at, lat, lng
       )
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz, $7::timestamptz, $8::timestamptz, $9, $10)
       ON CONFLICT (space_id, visitor_key) DO UPDATE SET
         device_id = EXCLUDED.device_id,
         user_id = EXCLUDED.user_id,
         last_seen_at = EXCLUDED.last_seen_at,
         paused_at = EXCLUDED.paused_at,
         expires_at = EXCLUDED.expires_at,
         verified_qr_at = EXCLUDED.verified_qr_at,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng`,
      [
        input.space_id,
        input.visitor_key,
        input.device_id,
        input.user_id,
        input.last_seen_at,
        input.paused_at,
        input.expires_at,
        input.verified_qr_at,
        input.lat ?? null,
        input.lng ?? null,
      ],
    );
  }

  async upsertCheckinsBatch(inputs: RadarCheckinUpsertInput[]): Promise<void> {
    if (inputs.length === 0) return;
    // Deduplicate by (space_id, visitor_key) so UNNEST upsert cannot hit the same row twice
    const dedup = new Map<string, RadarCheckinUpsertInput>();
    for (const item of inputs) {
      dedup.set(`${item.space_id}:${item.visitor_key}`, item);
    }
    const batch = Array.from(dedup.values());
    await this.deps.getPool().query(
      `INSERT INTO public.pool_checkins (
         space_id, visitor_key, device_id, user_id,
         last_seen_at, paused_at, expires_at, verified_qr_at, lat, lng
       )
       SELECT * FROM UNNEST(
         $1::uuid[],
         $2::text[],
         $3::uuid[],
         $4::uuid[],
         $5::timestamptz[],
         $6::timestamptz[],
         $7::timestamptz[],
         $8::timestamptz[],
         $9::double precision[],
         $10::double precision[]
       )
       ON CONFLICT (space_id, visitor_key) DO UPDATE SET
         device_id = EXCLUDED.device_id,
         user_id = EXCLUDED.user_id,
         last_seen_at = EXCLUDED.last_seen_at,
         paused_at = EXCLUDED.paused_at,
         expires_at = EXCLUDED.expires_at,
         verified_qr_at = EXCLUDED.verified_qr_at,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng`,
      [
        batch.map((i) => i.space_id),
        batch.map((i) => i.visitor_key),
        batch.map((i) => i.device_id),
        batch.map((i) => i.user_id),
        batch.map((i) => i.last_seen_at),
        batch.map((i) => i.paused_at),
        batch.map((i) => i.expires_at),
        batch.map((i) => i.verified_qr_at),
        batch.map((i) => i.lat ?? null),
        batch.map((i) => i.lng ?? null),
      ],
    );
  }

  async markCheckinPaused(spaceId: string, userId: string, pausedAtIso: string): Promise<void> {
    await this.deps.getPool().query(
      `UPDATE public.pool_checkins
       SET paused_at = $3::timestamptz
       WHERE space_id = $1::uuid AND user_id = $2::uuid`,
      [spaceId, userId, pausedAtIso],
    );
  }

  async deleteUserCheckin(spaceId: string, userId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.pool_checkins WHERE space_id = $1::uuid AND user_id = $2::uuid`, [
        spaceId,
        userId,
      ]);
  }

  async deleteDeviceCheckin(spaceId: string, visitorKey: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.pool_checkins WHERE space_id = $1::uuid AND visitor_key = $2`, [
        spaceId,
        visitorKey,
      ]);
  }

  async deleteAllSpaceCheckins(spaceId: string): Promise<number> {
    const res = await this.deps
      .getPool()
      .query(`DELETE FROM public.pool_checkins WHERE space_id = $1::uuid`, [spaceId]);
    return res.rowCount ?? 0;
  }

  async findUserCheckinSpaceIds(userId: string): Promise<string[]> {
    const res = await this.deps
      .getPool()
      .query(`SELECT space_id FROM public.pool_checkins WHERE user_id = $1::uuid`, [userId]);
    return (res.rows as Array<{ space_id: string }>).map((r) => r.space_id);
  }

  async deleteUserCheckinsInSpaces(userId: string, spaceIds: string[]): Promise<void> {
    const valid = spaceIds.filter(isValidUuid);
    if (valid.length === 0) return;
    await this.deps
      .getPool()
      .query(
        `DELETE FROM public.pool_checkins WHERE user_id = $1::uuid AND space_id = ANY($2::uuid[])`,
        [userId, valid],
      );
  }

  async countLiveCheckins(
    spaceId: string,
    sinceIso: string,
    nowIso = new Date().toISOString(),
  ): Promise<number> {
    const res = await this.deps.getPool().query(
      `SELECT count(DISTINCT COALESCE(user_id::text, visitor_key))::int AS cnt
       FROM public.pool_checkins
       WHERE space_id = $1::uuid
         AND paused_at IS NULL
         AND last_seen_at >= $2::timestamptz
         AND (expires_at IS NULL OR expires_at > $3::timestamptz)`,
      [spaceId, sinceIso, nowIso],
    );
    return toNumber(res.rows[0]?.cnt, 0);
  }

  async countLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    nowIso = new Date().toISOString(),
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    const valid = spaceIds.filter(isValidUuid);
    if (valid.length === 0) return map;
    const res = await this.deps.getPool().query(
      `SELECT space_id, count(DISTINCT COALESCE(user_id::text, visitor_key))::int AS cnt
       FROM public.pool_checkins
       WHERE space_id = ANY($1::uuid[])
         AND paused_at IS NULL
         AND last_seen_at >= $2::timestamptz
         AND (expires_at IS NULL OR expires_at > $3::timestamptz)
       GROUP BY space_id`,
      [valid, sinceIso, nowIso],
    );
    for (const row of res.rows as Array<{ space_id: string; cnt: number }>) {
      map.set(row.space_id, toNumber(row.cnt, 0));
    }
    return map;
  }

  async findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
    nowIso = new Date().toISOString(),
    openGeoBounds?: OpenCheckinGeoBounds,
  ): Promise<RadarCheckinRow[]> {
    const valid = spaceIds.filter(isValidUuid);
    if (valid.length === 0) return [];
    const params: unknown[] = [valid, sinceIso, nowIso, limit];
    let geoClause = "";
    if (openGeoBounds && isValidUuid(openGeoBounds.openSpaceId)) {
      params.push(
        openGeoBounds.openSpaceId,
        openGeoBounds.minLat,
        openGeoBounds.maxLat,
        openGeoBounds.minLng,
        openGeoBounds.maxLng,
      );
      geoClause = `
         AND (
           space_id <> $5::uuid
           OR (
             (lat IS NOT NULL AND lng IS NOT NULL AND lat BETWEEN $6 AND $7 AND lng BETWEEN $8 AND $9)
             OR (lat IS NULL AND lng IS NULL)
           )
         )`;
    }
    const res = await this.deps.getPool().query(
      `SELECT space_id, visitor_key, device_id, user_id, last_seen_at, paused_at, expires_at, verified_qr_at, lat, lng
       FROM public.pool_checkins
       WHERE space_id = ANY($1::uuid[])
         AND paused_at IS NULL
         AND last_seen_at >= $2::timestamptz
         AND (expires_at IS NULL OR expires_at > $3::timestamptz)${geoClause}
       ORDER BY last_seen_at DESC
       LIMIT $4`,
      params,
    );
    return (res.rows as Array<Record<string, any>>).map(mapCheckinRow);
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, RadarProfileSummary>> {
    const map = new Map<string, RadarProfileSummary>();
    const unique = Array.from(new Set(userIds.filter(isValidUuid)));
    if (unique.length === 0) return map;

    const res = await this.deps.getPool().query(
      `SELECT id, first_name, age, gender, bio, interests, photo_url, avatar_mode
       FROM public.profiles
       WHERE id = ANY($1::uuid[])`,
      [unique],
    );

    for (const p of res.rows as Array<Record<string, any>>) {
      map.set(p.id, {
        first_name: p.first_name ?? null,
        age: typeof p.age === "number" ? p.age : null,
        gender: normalizeGender(p.gender),
        bio: p.bio ?? null,
        interests: Array.isArray(p.interests)
          ? p.interests.filter((x): x is string => typeof x === "string").slice(0, 8)
          : [],
        photo_url: p.photo_url ?? null,
        avatar_mode: p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon",
      });
    }
    return map;
  }

  async findProfileFirstName(userId: string): Promise<string | null> {
    const res = await this.deps
      .getPool()
      .query(`SELECT first_name FROM public.profiles WHERE id = $1::uuid LIMIT 1`, [userId]);
    return (res.rows[0]?.first_name as string | null | undefined) ?? null;
  }

  async findChatsForParticipant(
    userId: string,
    deviceId: string | null,
  ): Promise<RadarChatSummary[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (isValidUuid(userId)) {
      params.push(userId);
      const idx = params.length;
      clauses.push(`participant_a_id = $${idx}::uuid OR participant_b_id = $${idx}::uuid`);
    }
    if (isValidUuid(deviceId)) {
      params.push(deviceId);
      const idx = params.length;
      clauses.push(`device_a = $${idx}::uuid OR device_b = $${idx}::uuid`);
    }
    if (clauses.length === 0) return [];

    const res = await this.deps.getPool().query(
      `SELECT id, kind, device_a, device_b, participant_a_id, participant_b_id, last_activity_at
       FROM public.chats
       WHERE left_a_at IS NULL AND left_b_at IS NULL AND frozen_at IS NULL
         AND (${clauses.join(" OR ")})`,
      params,
    );
    return (res.rows as Array<Record<string, any>>).map(
      (r) =>
        ({
          ...r,
          last_activity_at: toIso(r.last_activity_at),
        }) as RadarChatSummary,
    );
  }

  async findOutgoingPendingRequestTargets(
    userId: string,
  ): Promise<Array<{ to_device: string | null; to_user: string | null }>> {
    if (!isValidUuid(userId)) return [];
    const res = await this.deps.getPool().query(
      `SELECT to_device, to_user FROM public.contact_requests
       WHERE from_user = $1::uuid AND status = 'pending'`,
      [userId],
    );
    return res.rows as Array<{ to_device: string | null; to_user: string | null }>;
  }

  async findPendingRequestBetweenUsers(
    fromUser: string,
    toUser: string,
  ): Promise<{ id: string } | null> {
    const res = await this.deps.getPool().query(
      `SELECT id FROM public.contact_requests
       WHERE from_user = $1::uuid AND to_user = $2::uuid AND status = 'pending'
       LIMIT 1`,
      [fromUser, toUser],
    );
    return (res.rows[0] as { id: string } | undefined) ?? null;
  }

  async createPendingContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string;
    to_user: string;
  }): Promise<{ id: string }> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.contact_requests (from_device, to_device, from_user, to_user, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'pending')
         RETURNING id`,
        [input.from_device, input.to_device, input.from_user, input.to_user],
      );
      const row = res.rows[0] as { id: string } | undefined;
      if (!row) throw new InternalError("Could not send Direct Message request.");
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) {
        const existing = await this.findPendingRequestBetweenUsers(input.from_user, input.to_user);
        if (existing) return existing;
      }
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not send Direct Message request.");
    }
  }

  async acceptContactRequest(requestId: string): Promise<string> {
    return this.deps.acceptRequest(requestId);
  }

  async findChatSlotForUser(
    chatId: string,
    userId: string,
    deviceId: string | null,
  ): Promise<"a" | "b"> {
    const res = await this.deps.getPool().query(
      `SELECT participant_a_id, participant_b_id, device_a, device_b
       FROM public.chats
       WHERE id = $1::uuid
       LIMIT 1`,
      [chatId],
    );
    const data = res.rows[0] as
      | {
          participant_a_id: string | null;
          participant_b_id: string | null;
          device_a: string | null;
          device_b: string | null;
        }
      | undefined;
    if (data) {
      if (data.participant_a_id === userId || (deviceId && data.device_a === deviceId)) {
        return "a";
      }
      if (data.participant_b_id === userId || (deviceId && data.device_b === deviceId)) {
        return "b";
      }
    }
    return "b";
  }

  async insertChatMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
    createdAtIso: string,
  ): Promise<ChatRealtimeMessage | null> {
    const res = await this.deps.getPool().query(
      `INSERT INTO public.messages (chat_id, sender_slot, body, created_at)
       VALUES ($1::uuid, $2, $3, $4::timestamptz)
       RETURNING id, sender_slot, body, created_at`,
      [chatId, senderSlot, body, createdAtIso],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      id: row.id,
      sender_slot: row.sender_slot,
      body: row.body,
      created_at: toIso(row.created_at),
    } as ChatRealtimeMessage;
  }

  async touchChatActivity(chatId: string, lastActivityIso: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`UPDATE public.chats SET last_activity_at = $2::timestamptz WHERE id = $1::uuid`, [
        chatId,
        lastActivityIso,
      ]);
  }

  async createMutualWaveChat(input: {
    device_a: string;
    device_b: string;
    participant_a_id: string;
    participant_b_id: string;
    bound_at: string;
  }): Promise<{ id: string }> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.chats (
           kind, device_a, device_b,
           participant_a_id, participant_b_id,
           bound_at
         )
         VALUES ('note', $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz)
         RETURNING id`,
        [
          input.device_a,
          input.device_b,
          input.participant_a_id,
          input.participant_b_id,
          input.bound_at,
        ],
      );
      const row = res.rows[0] as { id: string } | undefined;
      if (!row) throw new InternalError("Could not open mutual chat.");
      return row;
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not open mutual chat.");
    }
  }
}
