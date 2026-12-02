import type {
  ChatRealtimeMessage,
  GenderOptionDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";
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
  cleanupPoolArtifacts: (spaceId: string, shortId?: string) => Promise<{ checkedOutCount: number }>;
  acceptRequest: (requestId: string) => Promise<string>;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

const SPACE_SELECT_COLS =
  "id, short_id, name, category, description, host_id, host_device_id, active, ends_at, created_at";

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

  async deleteSpaceArtifacts(
    spaceId: string,
    shortId: string,
  ): Promise<{ checkedOutCount: number }> {
    return this.deps.cleanupPoolArtifacts(spaceId, shortId);
  }

  async findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow>> {
    const map = new Map<string, RadarSpaceOfferRow>();
    if (spaceIds.length === 0) return map;

    const { data } = await this.deps.supabase
      .from("space_offers")
      .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
      .in("space_id", spaceIds);

    for (const o of (data ?? []) as RadarSpaceOfferRow[]) {
      map.set(o.space_id, o);
    }
    return map;
  }

  async findOfferBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow | null> {
    const { data } = await this.deps.supabase
      .from("space_offers")
      .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
      .eq("space_id", spaceId)
      .maybeSingle();
    return (data ?? null) as RadarSpaceOfferRow | null;
  }

  async upsertSpaceOffer(
    spaceId: string,
    offer: PoolOfferInputDto,
  ): Promise<RadarSpaceOfferRow | null> {
    const { data: existing } = await this.deps.supabase
      .from("space_offers")
      .select("id")
      .eq("space_id", spaceId)
      .maybeSingle();

    const payload = {
      title: offer.title,
      discount_label: offer.discountLabel,
      code: offer.code.toUpperCase(),
      terms: offer.terms,
      active: offer.active,
    };

    if (existing) {
      const { data } = await this.deps.supabase
        .from("space_offers")
        .update(payload)
        .eq("id", existing.id)
        .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
        .single();
      return (data ?? null) as RadarSpaceOfferRow | null;
    }

    const { data, error } = await this.deps.supabase
      .from("space_offers")
      .insert({ space_id: spaceId, ...payload })
      .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
      .single();
    if (error) return null;
    return (data ?? null) as RadarSpaceOfferRow | null;
  }

  async deleteSpaceOffer(spaceId: string): Promise<void> {
    await this.deps.supabase.from("space_offers").delete().eq("space_id", spaceId);
  }

  async findOfferRedemption(spaceId: string, contextKey: string): Promise<boolean> {
    const { data } = await this.deps.supabase
      .from("offer_redemptions")
      .select("id")
      .eq("space_id", spaceId)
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
        const offer = await this.findOfferBySpaceId(input.space_id);
        return { alreadyRedeemed: true, redemptions: offer?.redemptions_count ?? 0 };
      }
      throw new InternalError("Could not redeem offer right now.");
    }

    const offer = await this.findOfferBySpaceId(input.space_id);
    const nextCount = (offer?.redemptions_count ?? 0) + 1;
    await this.updateOfferRedemptionsCount(input.offer_id, nextCount);
    return { alreadyRedeemed: false, redemptions: nextCount };
  }

  async upsertCheckin(input: {
    space_id: string;
    visitor_key: string;
    device_id: string | null;
    user_id: string;
    last_seen_at: string;
  }): Promise<void> {
    await this.deps.supabase
      .from("pool_checkins")
      .upsert(input, { onConflict: "space_id,visitor_key" });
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

  async deleteAllSpaceCheckins(spaceId: string): Promise<void> {
    await this.deps.supabase.from("pool_checkins").delete().eq("space_id", spaceId);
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

  async countLiveCheckins(spaceId: string, sinceIso: string): Promise<number> {
    const { count } = await this.deps.supabase
      .from("pool_checkins")
      .select("visitor_key", { count: "exact", head: true })
      .eq("space_id", spaceId)
      .gte("last_seen_at", sinceIso);
    return count ?? 0;
  }

  async findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
  ): Promise<RadarCheckinRow[]> {
    if (spaceIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("pool_checkins")
      .select("space_id, visitor_key, device_id, user_id, last_seen_at")
      .in("space_id", spaceIds)
      .gte("last_seen_at", sinceIso)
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

  async createMutualHiChat(input: {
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
