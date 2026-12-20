import type {
  ChatRealtimeMessage,
  GenderOptionDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { ConflictError, InternalError } from "../../../kernel/errors";
import { isSafeFilterValue } from "../../chats";
import type {
  RadarChatSummary,
  RadarCheckinRow,
  RadarProfileSummary,
  RadarRepository,
  RadarSpaceOfferRow,
  RadarSpaceRecord,
} from "../ports/RadarRepository";

export interface SupabaseRadarRepositoryDeps {
  supabase: any;
  getPool?: () => Pool;
  cleanupPoolArtifacts: (spaceId: string, shortId?: string) => Promise<{ checkedOutCount: number }>;
  acceptRequest: (requestId: string) => Promise<string>;
}

function toIsoOrNull(val: unknown): string | null {
  if (val == null) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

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
    last_cleared_at: toIsoOrNull(r.last_cleared_at),
    active: r.active as boolean | null,
    ends_at: toIsoOrNull(r.ends_at),
    created_at: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
  };
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

const SPACE_SELECT_COLS =
  "id, short_id, name, category, description, host_id, host_device_id, host_org_id, lat, lng, radius_m, discoverable_on_map, require_preapproval, feed_paused, checkin_ttl_minutes, last_cleared_at, active, ends_at, created_at";

const OFFER_SELECT_COLS =
  "id, space_id, title, discount_label, code, terms, active, trigger_type, max_redemptions, expires_at, redemptions_count";

export class SupabaseRadarRepository implements RadarRepository {
  constructor(private readonly deps: SupabaseRadarRepositoryDeps) {}

  async ensureOpenSpace(): Promise<{ id: string; active: boolean } | null> {
    await this.deps.supabase
      .from("spaces")
      .upsert(
        {
          short_id: "open",
          name: "Nearby · Open",
          category: "other",
          description: "Everyone nearby with presence switched on.",
          active: true,
        },
        { onConflict: "short_id", ignoreDuplicates: true },
      );

    const { data: existing } = await this.deps.supabase
      .from("spaces")
      .select("id, active")
      .eq("short_id", "open")
      .maybeSingle();
    return (existing ?? null) as { id: string; active: boolean } | null;
  }

  async findSpacesByShortIds(shortIds: string[]): Promise<RadarSpaceRecord[]> {
    if (shortIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .in("short_id", shortIds);
    return (data ?? []) as RadarSpaceRecord[];
  }

  async findSpaceByShortId(shortId: string): Promise<RadarSpaceRecord | null> {
    const { data } = await this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .eq("short_id", shortId)
      .maybeSingle();
    return (data ?? null) as RadarSpaceRecord | null;
  }

  async findSpaceByShortIdIlike(shortId: string): Promise<RadarSpaceRecord | null> {
    const lower = shortId.trim().toLowerCase();
    const { data: exact } = await this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .eq("short_id", lower)
      .maybeSingle();
    if (exact) return exact as RadarSpaceRecord;

    const escaped = shortId.trim().replace(/[\\%_]/g, "\\$&");
    const { data } = await this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .ilike("short_id", escaped)
      .limit(1)
      .maybeSingle();
    return (data ?? null) as RadarSpaceRecord | null;
  }

  async findHostedSpaces(userId: string, deviceId: string | null): Promise<RadarSpaceRecord[]> {
    const byId = new Map<string, RadarSpaceRecord>();

    const { data: byUser } = await this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .eq("host_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    for (const s of (byUser ?? []) as RadarSpaceRecord[]) {
      byId.set(s.id, s);
    }

    if (deviceId) {
      const { data: byDevice } = await this.deps.supabase
        .from("spaces")
        .select(SPACE_SELECT_COLS)
        .is("host_id", null)
        .eq("host_device_id", deviceId)
        .limit(50);
      for (const s of (byDevice ?? []) as RadarSpaceRecord[]) {
        byId.set(s.id, s);
      }
    }

    return Array.from(byId.values());
  }

  async findVerifiedHostOrgIds(orgIds: string[]): Promise<Set<string>> {
    const out = new Set<string>();
    if (orgIds.length === 0) return out;
    if (this.deps.getPool) {
      const res = await this.deps.getPool().query(
        `SELECT id FROM public.host_organizations WHERE id = ANY($1::uuid[]) AND verification_status = 'verified'`,
        [orgIds],
      );
      for (const row of res.rows as Array<{ id?: string }>) {
        if (row.id) out.add(row.id);
      }
      return out;
    }
    const { data, error } = await this.deps.supabase
      .from("host_organizations")
      .select("id")
      .in("id", orgIds)
      .eq("verification_status", "verified");
    if (error) {
      throw new InternalError("Could not verify host organizations.");
    }
    for (const row of (data ?? []) as Array<{ id?: string }>) {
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
    if (this.deps.getPool) {
      const pool = this.deps.getPool();
      const params: unknown[] = [];
      let boundsClause = "";
      if (bounds) {
        params.push(bounds.minLat, bounds.maxLat, bounds.minLng, bounds.maxLng);
        boundsClause = `AND lat BETWEEN $1 AND $2 AND lng BETWEEN $3 AND $4`;
      }
      const res = await pool.query(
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

    let query = this.deps.supabase
      .from("spaces")
      .select(SPACE_SELECT_COLS)
      .eq("active", true)
      .eq("discoverable_on_map", true)
      .neq("short_id", "open")
      .not("lat", "is", null)
      .not("lng", "is", null);

    if (bounds) {
      query = query
        .gte("lat", bounds.minLat)
        .lte("lat", bounds.maxLat)
        .gte("lng", bounds.minLng)
        .lte("lng", bounds.maxLng);
    }

    const { data, error } = await query
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) {
      throw new InternalError("Could not query nearby venue Spaces.");
    }
    return (data ?? []) as RadarSpaceRecord[];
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
    const { data: row, error } = await this.deps.supabase
      .from("spaces")
      .insert({
        ...input,
        short_id: input.short_id.trim().toLowerCase(),
        active: true,
      })
      .select(SPACE_SELECT_COLS)
      .single();

    if (error?.code === "23505") {
      throw new ConflictError("That space code is already taken.");
    }
    if (error || !row) {
      throw new InternalError("Could not create hosted space.");
    }
    return row as RadarSpaceRecord;
  }

  async setSpaceActive(spaceId: string, active: boolean): Promise<void> {
    await this.deps.supabase.from("spaces").update({ active }).eq("id", spaceId);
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
    const { data, error } = await this.deps.supabase
      .from("spaces")
      .update(patch)
      .eq("id", spaceId)
      .select(SPACE_SELECT_COLS)
      .maybeSingle();
    if (error) {
      throw new InternalError("Could not update space settings.");
    }
    return (data ?? null) as RadarSpaceRecord | null;
  }

  async setSpaceLastCleared(spaceId: string, clearedAtIso: string): Promise<void> {
    await this.deps.supabase
      .from("spaces")
      .update({ last_cleared_at: clearedAtIso })
      .eq("id", spaceId);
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
      const preferred = list.find((o) => o.active && o.trigger_type === "pair_match") ?? list.find((o) => o.active) ?? list[0];
      if (preferred) map.set(spaceId, preferred);
    }
    return map;
  }

  async findOffersListBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>> {
    const map = new Map<string, RadarSpaceOfferRow[]>();
    if (spaceIds.length === 0) return map;

    const { data } = await this.deps.supabase
      .from("space_offers")
      .select(OFFER_SELECT_COLS)
      .in("space_id", spaceIds)
      .order("created_at", { ascending: true });

    for (const o of (data ?? []) as RadarSpaceOfferRow[]) {
      const existing = map.get(o.space_id);
      if (existing) {
        existing.push(o);
      } else {
        map.set(o.space_id, [o]);
      }
    }
    return map;
  }

  async findOffersListBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow[]> {
    const { data } = await this.deps.supabase
      .from("space_offers")
      .select(OFFER_SELECT_COLS)
      .eq("space_id", spaceId)
      .order("created_at", { ascending: true });
    return (data ?? []) as RadarSpaceOfferRow[];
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
    const { data } = await this.deps.supabase
      .from("space_offers")
      .select(OFFER_SELECT_COLS)
      .eq("id", offerId)
      .maybeSingle();
    return (data ?? null) as RadarSpaceOfferRow | null;
  }

  async upsertSpaceOffer(
    spaceId: string,
    offer: PoolOfferInputDto,
    options?: { replacePrimary?: boolean },
  ): Promise<RadarSpaceOfferRow | null> {
    const payload = {
      title: offer.title,
      discount_label: offer.discountLabel,
      code: offer.code.toUpperCase(),
      terms: offer.terms,
      active: offer.active,
      trigger_type: offer.triggerType ?? "pair_match",
      max_redemptions: offer.maxRedemptions ?? null,
      expires_at: offer.expiresAt ?? null,
    };

    if (offer.id) {
      const { data } = await this.deps.supabase
        .from("space_offers")
        .update(payload)
        .eq("id", offer.id)
        .eq("space_id", spaceId)
        .select(OFFER_SELECT_COLS)
        .maybeSingle();
      if (data) return data as RadarSpaceOfferRow;
    }

    if (!offer.id && options?.replacePrimary === true) {
      const { data: existingList } = await this.deps.supabase
        .from("space_offers")
        .select("id")
        .eq("space_id", spaceId)
        .eq("trigger_type", payload.trigger_type)
        .limit(1);

      if (Array.isArray(existingList) && existingList[0]?.id) {
        const { data } = await this.deps.supabase
          .from("space_offers")
          .update(payload)
          .eq("id", existingList[0].id)
          .select(OFFER_SELECT_COLS)
          .single();
        return (data ?? null) as RadarSpaceOfferRow | null;
      }
    }

    const { data, error } = await this.deps.supabase
      .from("space_offers")
      .insert({ space_id: spaceId, ...payload })
      .select(OFFER_SELECT_COLS)
      .single();
    if (error) return null;
    return (data ?? null) as RadarSpaceOfferRow | null;
  }

  async deleteSpaceOffer(spaceId: string): Promise<void> {
    await this.deps.supabase.from("space_offers").delete().eq("space_id", spaceId);
  }

  async deleteSpaceOfferById(spaceId: string, offerId: string): Promise<void> {
    await this.deps.supabase
      .from("space_offers")
      .delete()
      .eq("space_id", spaceId)
      .eq("id", offerId);
  }

  async findOfferRedemption(offerId: string, contextKey: string): Promise<boolean> {
    const { data } = await this.deps.supabase
      .from("offer_redemptions")
      .select("id")
      .eq("offer_id", offerId)
      .eq("context_key", contextKey)
      .maybeSingle();
    return Boolean(data);
  }

  async insertOfferRedemption(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<boolean> {
    const { error } = await this.deps.supabase.from("offer_redemptions").insert(input);
    return !error;
  }

  async updateOfferRedemptionsCount(offerId: string, nextCount: number): Promise<void> {
    await this.deps.supabase
      .from("space_offers")
      .update({ redemptions_count: nextCount })
      .eq("id", offerId);
  }

  async redeemOfferAtomic(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<{ alreadyRedeemed: boolean; redemptions: number }> {
    const { data: rpcRows, error: rpcErr } = await this.deps.supabase.rpc(
      "redeem_space_offer_atomic",
      {
        p_offer_id: input.offer_id,
        p_space_id: input.space_id,
        p_context_key: input.context_key,
        p_device_id: input.redeemed_by_device,
        p_user_id: input.redeemed_by_user,
      },
    );

    if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
      const row = rpcRows[0] as { already_redeemed: boolean; redemptions: number };
      return {
        alreadyRedeemed: Boolean(row.already_redeemed),
        redemptions: Number(row.redemptions ?? 0),
      };
    }

    if (rpcErr && rpcErr.code !== "42883") {
      throw new InternalError("Could not redeem offer right now.");
    }

    const { error: insErr } = await this.deps.supabase.from("offer_redemptions").insert(input);
    if (insErr) {
      if (insErr.code === "23505") {
        const offer = await this.findOfferById(input.offer_id);
        return { alreadyRedeemed: true, redemptions: offer?.redemptions_count ?? 0 };
      }
      throw new InternalError("Could not redeem offer right now.");
    }

    const offer = await this.findOfferById(input.offer_id);
    const nextCount = (offer?.redemptions_count ?? 0) + 1;
    await this.updateOfferRedemptionsCount(input.offer_id, nextCount);
    return { alreadyRedeemed: false, redemptions: nextCount };
  }

  async findUserCheckin(spaceId: string, userId: string): Promise<RadarCheckinRow | null> {
    const { data } = await this.deps.supabase
      .from("pool_checkins")
      .select("space_id, visitor_key, device_id, user_id, last_seen_at, paused_at, expires_at, verified_qr_at")
      .eq("space_id", spaceId)
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data ?? null) as RadarCheckinRow | null;
  }

  async upsertCheckin(input: {
    space_id: string;
    visitor_key: string;
    device_id: string | null;
    user_id: string;
    last_seen_at: string;
    paused_at: string | null;
    expires_at: string | null;
    verified_qr_at: string | null;
  }): Promise<void> {
    await this.deps.supabase
      .from("pool_checkins")
      .upsert(input, { onConflict: "space_id,visitor_key" });
  }

  async markCheckinPaused(spaceId: string, userId: string, pausedAtIso: string): Promise<void> {
    await this.deps.supabase
      .from("pool_checkins")
      .update({ paused_at: pausedAtIso })
      .eq("space_id", spaceId)
      .eq("user_id", userId);
  }

  async deleteUserCheckin(spaceId: string, userId: string): Promise<void> {
    await this.deps.supabase
      .from("pool_checkins")
      .delete()
      .eq("space_id", spaceId)
      .eq("user_id", userId);
  }

  async deleteDeviceCheckin(spaceId: string, visitorKey: string): Promise<void> {
    await this.deps.supabase
      .from("pool_checkins")
      .delete()
      .eq("space_id", spaceId)
      .eq("visitor_key", visitorKey);
  }

  async deleteAllSpaceCheckins(spaceId: string): Promise<number> {
    const { data } = await this.deps.supabase
      .from("pool_checkins")
      .delete()
      .eq("space_id", spaceId)
      .select("visitor_key");
    return Array.isArray(data) ? data.length : 0;
  }

  async findUserCheckinSpaceIds(userId: string): Promise<string[]> {
    const { data } = await this.deps.supabase
      .from("pool_checkins")
      .select("space_id")
      .eq("user_id", userId);
    return ((data ?? []) as Array<{ space_id: string }>).map((r) => r.space_id);
  }

  async deleteUserCheckinsInSpaces(userId: string, spaceIds: string[]): Promise<void> {
    if (spaceIds.length === 0) return;
    await this.deps.supabase
      .from("pool_checkins")
      .delete()
      .eq("user_id", userId)
      .in("space_id", spaceIds);
  }

  async countLiveCheckins(
    spaceId: string,
    sinceIso: string,
    nowIso = new Date().toISOString(),
  ): Promise<number> {
    const { count } = await this.deps.supabase
      .from("pool_checkins")
      .select("visitor_key", { count: "exact", head: true })
      .eq("space_id", spaceId)
      .is("paused_at", null)
      .gte("last_seen_at", sinceIso)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`);
    return count ?? 0;
  }

  async findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
    nowIso = new Date().toISOString(),
  ): Promise<RadarCheckinRow[]> {
    if (spaceIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("pool_checkins")
      .select("space_id, visitor_key, device_id, user_id, last_seen_at, paused_at, expires_at, verified_qr_at")
      .in("space_id", spaceIds)
      .is("paused_at", null)
      .gte("last_seen_at", sinceIso)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("last_seen_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as RadarCheckinRow[];
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, RadarProfileSummary>> {
    const map = new Map<string, RadarProfileSummary>();
    if (userIds.length === 0) return map;

    const { data } = await this.deps.supabase
      .from("profiles")
      .select("id, first_name, age, gender, bio, interests, photo_url, avatar_mode")
      .in("id", userIds);

    for (const p of (data ?? []) as Array<{
      id: string;
      first_name?: string | null;
      age?: number | null;
      gender?: unknown;
      bio?: string | null;
      interests?: unknown;
      photo_url?: string | null;
      avatar_mode?: string | null;
    }>) {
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
    const { data } = await this.deps.supabase
      .from("profiles")
      .select("first_name")
      .eq("id", userId)
      .maybeSingle();
    return (data?.first_name as string | null | undefined) ?? null;
  }

  async findChatsForParticipant(
    userId: string,
    deviceId: string | null,
  ): Promise<RadarChatSummary[]> {
    const filters: string[] = [];
    if (isSafeFilterValue(userId)) {
      filters.push(`participant_a_id.eq.${userId}`, `participant_b_id.eq.${userId}`);
    }
    if (deviceId && isSafeFilterValue(deviceId)) {
      filters.push(`device_a.eq.${deviceId}`, `device_b.eq.${deviceId}`);
    }
    if (filters.length === 0) return [];

    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, device_a, device_b, participant_a_id, participant_b_id, expires_at, last_activity_at",
      )
      .is("left_a_at", null)
      .is("left_b_at", null)
      .is("frozen_at", null)
      .or(filters.join(","));
    return (data ?? []) as RadarChatSummary[];
  }

  async findOutgoingPendingRequestTargets(
    userId: string,
  ): Promise<Array<{ to_device: string | null; to_user: string | null }>> {
    if (!isSafeFilterValue(userId)) return [];
    const { data } = await this.deps.supabase
      .from("contact_requests")
      .select("to_device, to_user")
      .eq("from_user", userId)
      .eq("status", "pending");
    return (data ?? []) as Array<{ to_device: string | null; to_user: string | null }>;
  }

  async findPendingRequestBetweenUsers(
    fromUser: string,
    toUser: string,
  ): Promise<{ id: string } | null> {
    const { data } = await this.deps.supabase
      .from("contact_requests")
      .select("id")
      .eq("from_user", fromUser)
      .eq("to_user", toUser)
      .eq("status", "pending")
      .maybeSingle();
    return (data ?? null) as { id: string } | null;
  }

  async createPendingContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string;
    to_user: string;
  }): Promise<{ id: string }> {
    const { data, error } = await this.deps.supabase
      .from("contact_requests")
      .insert({
        ...input,
        status: "pending",
      })
      .select("id")
      .single();

    if (error?.code === "23505") {
      const existing = await this.findPendingRequestBetweenUsers(input.from_user, input.to_user);
      if (existing) return existing;
    }
    if (error || !data) {
      throw new InternalError("Could not send Direct Message request.");
    }
    return data as { id: string };
  }

  async acceptContactRequest(requestId: string): Promise<string> {
    return this.deps.acceptRequest(requestId);
  }

  async findChatSlotForUser(
    chatId: string,
    userId: string,
    deviceId: string | null,
  ): Promise<"a" | "b"> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select("participant_a_id, participant_b_id, device_a, device_b")
      .eq("id", chatId)
      .maybeSingle();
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
    const { data } = await this.deps.supabase
      .from("messages")
      .insert({
        chat_id: chatId,
        sender_slot: senderSlot,
        body,
        created_at: createdAtIso,
      })
      .select("id, sender_slot, body, created_at")
      .single();
    return (data ?? null) as ChatRealtimeMessage | null;
  }

  async touchChatActivity(chatId: string, lastActivityIso: string): Promise<void> {
    await this.deps.supabase
      .from("chats")
      .update({ last_activity_at: lastActivityIso })
      .eq("id", chatId);
  }

  async createMutualWaveChat(input: {
    device_a: string;
    device_b: string;
    participant_a_id: string;
    participant_b_id: string;
    anon_token_a: string | null;
    anon_token_b: string;
    bound_at: string;
  }): Promise<{ id: string }> {
    const { data, error } = await this.deps.supabase
      .from("chats")
      .insert({
        kind: "note",
        expires_at: null,
        ...input,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new InternalError("Could not open mutual chat.");
    }
    return data as { id: string };
  }
}
