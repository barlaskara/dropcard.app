import type { ChatRealtimeMessage, PoolOfferInputDto } from "@dropnote/contracts";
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

export class InMemoryRadarRepository implements RadarRepository {
  spaces: RadarSpaceRecord[] = [];
  offers: RadarSpaceOfferRow[] = [];
  redemptions: Array<{ offer_id: string; space_id: string; context_key: string }> = [];
  checkins: RadarCheckinRow[] = [];
  profiles = new Map<string, RadarProfileSummary>();
  chats: RadarChatSummary[] = [];
  contactRequests: Array<{
    id: string;
    from_device: string;
    to_device: string;
    from_user: string;
    to_user: string;
    status: string;
  }> = [];
  messages: Array<ChatRealtimeMessage & { chat_id: string }> = [];
  radarEnabledByUser = new Map<string, boolean>();

  async isUserRadarEnabled(userId: string): Promise<boolean> {
    return this.radarEnabledByUser.get(userId) ?? true;
  }

  async ensureOpenSpace(): Promise<RadarSpaceRecord | null> {
    const existing = this.spaces.find((s) => s.short_id === "open");
    if (existing) return existing;

    const created: RadarSpaceRecord = {
      id: "space-open",
      short_id: "open",
      name: "Nearby · Open",
      category: "other",
      description: "Everyone nearby with presence switched on.",
      host_id: null,
      host_device_id: null,
      lat: null,
      lng: null,
      radius_m: null,
      discoverable_on_map: false,
      require_preapproval: false,
      feed_paused: false,
      checkin_ttl_minutes: 180,
      last_cleared_at: null,
      active: true,
      ends_at: null,
      created_at: new Date().toISOString(),
    };
    this.spaces.push(created);
    return created;
  }

  async findSpacesByShortIds(shortIds: string[]): Promise<RadarSpaceRecord[]> {
    const set = new Set(shortIds);
    return this.spaces.filter((s) => set.has(s.short_id));
  }

  async findSpaceByShortId(shortId: string): Promise<RadarSpaceRecord | null> {
    return this.spaces.find((s) => s.short_id === shortId) ?? null;
  }

  async findSpaceByShortIdIlike(shortId: string): Promise<RadarSpaceRecord | null> {
    const lower = shortId.toLowerCase();
    return this.spaces.find((s) => s.short_id.toLowerCase() === lower) ?? null;
  }

  async findHostedSpaces(userId: string, deviceId: string | null): Promise<RadarSpaceRecord[]> {
    return this.spaces.filter(
      (s) => s.host_id === userId || (s.host_id == null && deviceId != null && s.host_device_id === deviceId),
    );
  }

  verifiedOrgIds = new Set<string>();

  async findVerifiedHostOrgIds(orgIds: string[]): Promise<Set<string>> {
    const out = new Set<string>();
    for (const id of orgIds) {
      if (this.verifiedOrgIds.has(id)) out.add(id);
    }
    return out;
  }

  async findDiscoverableActiveSpaces(bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }): Promise<RadarSpaceRecord[]> {
    return this.spaces.filter((s) => {
      if (s.short_id === "open" || !s.active || s.discoverable_on_map === false) return false;
      if (s.lat == null || s.lng == null) return false;
      const lat = Number(s.lat);
      const lng = Number(s.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
      if (
        bounds &&
        (lat < bounds.minLat || lat > bounds.maxLat || lng < bounds.minLng || lng > bounds.maxLng)
      ) {
        return false;
      }
      return true;
    });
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
    const row: RadarSpaceRecord = {
      id: `space-${crypto.randomUUID()}`,
      short_id: input.short_id,
      name: input.name,
      category: input.category,
      description: input.description,
      host_id: input.host_id,
      host_device_id: input.host_device_id,
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radius_m,
      discoverable_on_map: input.discoverable_on_map,
      require_preapproval: input.require_preapproval,
      feed_paused: false,
      checkin_ttl_minutes: input.checkin_ttl_minutes,
      last_cleared_at: null,
      active: true,
      ends_at: input.ends_at,
      created_at: new Date().toISOString(),
    };
    this.spaces.push(row);
    return row;
  }

  async setSpaceActive(spaceId: string, active: boolean): Promise<void> {
    const sp = this.spaces.find((s) => s.id === spaceId);
    if (sp) sp.active = active;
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
    const sp = this.spaces.find((s) => s.id === spaceId);
    if (!sp) return null;
    if (patch.discoverable_on_map !== undefined) sp.discoverable_on_map = patch.discoverable_on_map;
    if (patch.require_preapproval !== undefined) sp.require_preapproval = patch.require_preapproval;
    if (patch.feed_paused !== undefined) sp.feed_paused = patch.feed_paused;
    if (patch.checkin_ttl_minutes !== undefined) sp.checkin_ttl_minutes = patch.checkin_ttl_minutes;
    if (patch.ends_at !== undefined) sp.ends_at = patch.ends_at;
    return sp;
  }

  async setSpaceLastCleared(spaceId: string, clearedAtIso: string): Promise<void> {
    const sp = this.spaces.find((s) => s.id === spaceId);
    if (sp) sp.last_cleared_at = clearedAtIso;
  }

  async deleteSpaceArtifacts(spaceId: string): Promise<{ checkedOutCount: number }> {
    const affected = new Set(
      this.checkins
        .filter((c) => c.space_id === spaceId)
        .map((c) => c.user_id || c.device_id || c.visitor_key),
    );
    this.checkins = this.checkins.filter((c) => c.space_id !== spaceId);
    this.offers = this.offers.filter((o) => o.space_id !== spaceId);
    this.redemptions = this.redemptions.filter((r) => r.space_id !== spaceId);
    this.spaces = this.spaces.filter((s) => s.id !== spaceId);
    return { checkedOutCount: affected.size };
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
    const set = new Set(spaceIds);
    for (const o of this.offers) {
      if (!set.has(o.space_id)) continue;
      const list = map.get(o.space_id);
      if (list) list.push(o);
      else map.set(o.space_id, [o]);
    }
    return map;
  }

  async findOffersListBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow[]> {
    return this.offers.filter((o) => o.space_id === spaceId);
  }

  async findOfferBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow | null> {
    const list = await this.findOffersListBySpaceId(spaceId);
    return (
      list.find((o) => o.active && o.trigger_type === "pair_match") ??
      list.find((o) => o.active) ??
      list[0] ??
      null
    );
  }

  async findOfferById(offerId: string): Promise<RadarSpaceOfferRow | null> {
    return this.offers.find((o) => o.id === offerId) ?? null;
  }

  async upsertSpaceOffer(
    spaceId: string,
    offer: PoolOfferInputDto,
    options?: { replacePrimary?: boolean },
  ): Promise<RadarSpaceOfferRow | null> {
    const triggerType = offer.triggerType ?? "pair_match";
    const existing = offer.id
      ? this.offers.find((o) => o.id === offer.id && o.space_id === spaceId)
      : options?.replacePrimary === true
        ? this.offers.find((o) => o.space_id === spaceId && (o.trigger_type ?? "pair_match") === triggerType)
        : undefined;

    if (existing) {
      existing.title = offer.title;
      existing.discount_label = offer.discountLabel;
      existing.code = offer.code.toUpperCase();
      existing.terms = offer.terms;
      existing.active = offer.active;
      existing.trigger_type = triggerType;
      existing.max_redemptions = offer.maxRedemptions ?? null;
      existing.expires_at = offer.expiresAt ?? null;
      return existing;
    }
    const created: RadarSpaceOfferRow = {
      id: offer.id ?? `offer-${crypto.randomUUID()}`,
      space_id: spaceId,
      title: offer.title,
      discount_label: offer.discountLabel,
      code: offer.code.toUpperCase(),
      terms: offer.terms,
      active: offer.active,
      trigger_type: triggerType,
      max_redemptions: offer.maxRedemptions ?? null,
      expires_at: offer.expiresAt ?? null,
      redemptions_count: 0,
    };
    this.offers.push(created);
    return created;
  }

  async deleteSpaceOffer(spaceId: string): Promise<void> {
    this.offers = this.offers.filter((o) => o.space_id !== spaceId);
  }

  async deleteSpaceOfferById(spaceId: string, offerId: string): Promise<void> {
    this.offers = this.offers.filter((o) => !(o.space_id === spaceId && o.id === offerId));
  }

  async findOfferRedemption(offerId: string, contextKey: string): Promise<boolean> {
    return this.redemptions.some(
      (r) => r.offer_id === offerId && r.context_key === contextKey,
    );
  }

  async insertOfferRedemption(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<boolean> {
    if (await this.findOfferRedemption(input.offer_id, input.context_key)) return false;
    this.redemptions.push({
      offer_id: input.offer_id,
      space_id: input.space_id,
      context_key: input.context_key,
    });
    return true;
  }

  async updateOfferRedemptionsCount(offerId: string, nextCount: number): Promise<void> {
    const offer = this.offers.find((o) => o.id === offerId);
    if (offer) offer.redemptions_count = nextCount;
  }

  async redeemOfferAtomic(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<{ alreadyRedeemed: boolean; redemptions: number }> {
    const offer = this.offers.find((o) => o.id === input.offer_id);
    if (!offer || !offer.active) {
      return { alreadyRedeemed: true, redemptions: offer?.redemptions_count ?? 0 };
    }
    if (offer.expires_at && Date.parse(offer.expires_at) <= Date.now()) {
      return { alreadyRedeemed: true, redemptions: offer.redemptions_count ?? 0 };
    }
    if (
      offer.max_redemptions != null &&
      (offer.redemptions_count ?? 0) >= offer.max_redemptions
    ) {
      return { alreadyRedeemed: true, redemptions: offer.redemptions_count ?? 0 };
    }
    if (await this.findOfferRedemption(input.offer_id, input.context_key)) {
      return { alreadyRedeemed: true, redemptions: offer.redemptions_count ?? 0 };
    }
    this.redemptions.push({
      offer_id: input.offer_id,
      space_id: input.space_id,
      context_key: input.context_key,
    });
    const nextCount = (offer.redemptions_count ?? 0) + 1;
    offer.redemptions_count = nextCount;
    return { alreadyRedeemed: false, redemptions: nextCount };
  }

  async findUserCheckin(spaceId: string, userId: string): Promise<RadarCheckinRow | null> {
    return (
      this.checkins
        .filter((c) => c.space_id === spaceId && c.user_id === userId)
        .sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at))[0] ?? null
    );
  }

  async findUserCheckinsBySpaceIds(
    spaceIds: string[],
    userId: string,
  ): Promise<Map<string, RadarCheckinRow>> {
    const out = new Map<string, RadarCheckinRow>();
    const set = new Set(spaceIds);
    const matching = this.checkins
      .filter((c) => set.has(c.space_id) && c.user_id === userId)
      .sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));
    for (const row of matching) {
      if (!out.has(row.space_id)) out.set(row.space_id, row);
    }
    return out;
  }

  async upsertCheckin(input: RadarCheckinUpsertInput): Promise<void> {
    const existing = this.checkins.find(
      (c) => c.space_id === input.space_id && c.visitor_key === input.visitor_key,
    );
    if (existing) {
      existing.device_id = input.device_id;
      existing.user_id = input.user_id;
      existing.last_seen_at = input.last_seen_at;
      existing.paused_at = input.paused_at;
      existing.expires_at = input.expires_at;
      existing.verified_qr_at = input.verified_qr_at;
      existing.lat = input.lat ?? null;
      existing.lng = input.lng ?? null;
    } else {
      this.checkins.push({ ...input, lat: input.lat ?? null, lng: input.lng ?? null });
    }
  }

  async upsertCheckinsBatch(inputs: RadarCheckinUpsertInput[]): Promise<void> {
    for (const item of inputs) {
      await this.upsertCheckin(item);
    }
  }

  async markCheckinPaused(spaceId: string, userId: string, pausedAtIso: string): Promise<void> {
    for (const c of this.checkins) {
      if (c.space_id === spaceId && c.user_id === userId) {
        c.paused_at = pausedAtIso;
      }
    }
  }

  async deleteUserCheckin(spaceId: string, userId: string): Promise<void> {
    this.checkins = this.checkins.filter(
      (c) => !(c.space_id === spaceId && c.user_id === userId),
    );
  }

  async deleteDeviceCheckin(spaceId: string, visitorKey: string): Promise<void> {
    this.checkins = this.checkins.filter(
      (c) => !(c.space_id === spaceId && c.visitor_key === visitorKey),
    );
  }

  async deleteAllSpaceCheckins(spaceId: string): Promise<number> {
    const before = this.checkins.length;
    this.checkins = this.checkins.filter((c) => c.space_id !== spaceId);
    return before - this.checkins.length;
  }

  async findUserCheckinSpaceIds(userId: string): Promise<string[]> {
    return this.checkins.filter((c) => c.user_id === userId).map((c) => c.space_id);
  }

  async deleteUserCheckinsInSpaces(userId: string, spaceIds: string[]): Promise<void> {
    const set = new Set(spaceIds);
    this.checkins = this.checkins.filter((c) => !(c.user_id === userId && set.has(c.space_id)));
  }

  async countLiveCheckins(
    spaceId: string,
    sinceIso: string,
    nowIso = new Date().toISOString(),
  ): Promise<number> {
    const counts = await this.countLiveCheckinsBySpaceIds([spaceId], sinceIso, nowIso);
    return counts.get(spaceId) ?? 0;
  }

  async countLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    nowIso = new Date().toISOString(),
  ): Promise<Map<string, number>> {
    const set = new Set(spaceIds);
    const sinceMs = Date.parse(sinceIso);
    const nowMs = Date.parse(nowIso);
    const distinctBySpace = new Map<string, Set<string>>();
    for (const c of this.checkins) {
      if (
        !set.has(c.space_id) ||
        c.paused_at != null ||
        Date.parse(c.last_seen_at) < sinceMs ||
        (c.expires_at != null && Date.parse(c.expires_at) <= nowMs)
      ) {
        continue;
      }
      const key = c.user_id ?? c.visitor_key;
      let bucket = distinctBySpace.get(c.space_id);
      if (!bucket) {
        bucket = new Set<string>();
        distinctBySpace.set(c.space_id, bucket);
      }
      bucket.add(key);
    }
    const out = new Map<string, number>();
    for (const [spaceId, bucket] of distinctBySpace.entries()) {
      out.set(spaceId, bucket.size);
    }
    return out;
  }

  async findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
    nowIso = new Date().toISOString(),
    openGeoBounds?: OpenCheckinGeoBounds,
  ): Promise<RadarCheckinRow[]> {
    const set = new Set(spaceIds);
    const sinceMs = Date.parse(sinceIso);
    const nowMs = Date.parse(nowIso);
    return this.checkins
      .filter((c) => {
        if (
          !set.has(c.space_id) ||
          c.paused_at != null ||
          Date.parse(c.last_seen_at) < sinceMs ||
          (c.expires_at != null && Date.parse(c.expires_at) <= nowMs)
        ) {
          return false;
        }
        if (openGeoBounds && c.space_id === openGeoBounds.openSpaceId) {
          if (c.lat != null && c.lng != null) {
            return (
              c.lat >= openGeoBounds.minLat &&
              c.lat <= openGeoBounds.maxLat &&
              c.lng >= openGeoBounds.minLng &&
              c.lng <= openGeoBounds.maxLng
            );
          }
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at))
      .slice(0, limit);
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, RadarProfileSummary>> {
    const out = new Map<string, RadarProfileSummary>();
    for (const uid of userIds) {
      const p = this.profiles.get(uid);
      if (p) out.set(uid, p);
    }
    return out;
  }

  async findProfileFirstName(userId: string): Promise<string | null> {
    return this.profiles.get(userId)?.first_name ?? null;
  }

  async findChatsForParticipant(
    userId: string,
    deviceId: string | null,
  ): Promise<RadarChatSummary[]> {
    return this.chats.filter(
      (c) =>
        c.participant_a_id === userId ||
        c.participant_b_id === userId ||
        (deviceId != null && (c.device_a === deviceId || c.device_b === deviceId)),
    );
  }

  async findOutgoingPendingRequestTargets(
    userId: string,
  ): Promise<Array<{ to_device: string | null; to_user: string | null }>> {
    return this.contactRequests
      .filter((r) => r.from_user === userId && r.status === "pending")
      .map((r) => ({ to_device: r.to_device, to_user: r.to_user }));
  }

  async findPendingRequestBetweenUsers(
    fromUser: string,
    toUser: string,
  ): Promise<{ id: string } | null> {
    const match = this.contactRequests.find(
      (r) => r.from_user === fromUser && r.to_user === toUser && r.status === "pending",
    );
    return match ? { id: match.id } : null;
  }

  async createPendingContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string;
    to_user: string;
  }): Promise<{ id: string }> {
    const id = `req-${crypto.randomUUID()}`;
    this.contactRequests.push({ id, ...input, status: "pending" });
    return { id };
  }

  async acceptContactRequest(requestId: string): Promise<string> {
    const req = this.contactRequests.find((r) => r.id === requestId);
    if (!req) throw new Error("Request not found.");
    req.status = "accepted";
    const chatId = `chat-${crypto.randomUUID()}`;
    this.chats.push({
      id: chatId,
      kind: "contact",
      device_a: req.from_device,
      device_b: req.to_device,
      participant_a_id: req.from_user,
      participant_b_id: req.to_user,
      last_activity_at: new Date().toISOString(),
    });
    return chatId;
  }

  async findChatSlotForUser(
    chatId: string,
    userId: string,
    deviceId: string | null,
  ): Promise<"a" | "b"> {
    const chat = this.chats.find((c) => c.id === chatId);
    if (chat) {
      if (chat.participant_a_id === userId || (deviceId && chat.device_a === deviceId)) {
        return "a";
      }
      if (chat.participant_b_id === userId || (deviceId && chat.device_b === deviceId)) {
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
    const msg: ChatRealtimeMessage & { chat_id: string } = {
      id: `msg-${crypto.randomUUID()}`,
      chat_id: chatId,
      sender_slot: senderSlot,
      body,
      created_at: createdAtIso,
    };
    this.messages.push(msg);
    return {
      id: msg.id,
      sender_slot: msg.sender_slot,
      body: msg.body,
      created_at: msg.created_at,
    };
  }

  async touchChatActivity(chatId: string, lastActivityIso: string): Promise<void> {
    const chat = this.chats.find((c) => c.id === chatId);
    if (chat) chat.last_activity_at = lastActivityIso;
  }

  async createMutualWaveChat(input: {
    device_a: string;
    device_b: string;
    participant_a_id: string;
    participant_b_id: string;
    bound_at: string;
  }): Promise<{ id: string }> {
    const id = `wave-chat-${crypto.randomUUID()}`;
    this.chats.push({
      id,
      kind: "note",
      device_a: input.device_a,
      device_b: input.device_b,
      participant_a_id: input.participant_a_id,
      participant_b_id: input.participant_b_id,
      last_activity_at: input.bound_at,
    });
    return { id };
  }
}
