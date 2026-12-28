import type {
  ChatRealtimeMessage,
  GenderOptionDto,
  OfferTriggerTypeDto,
  PoolOfferDto,
  PoolOfferInputDto,
} from "@dropnote/contracts";

export interface RadarSpaceRecord {
  id: string;
  short_id: string;
  name: string;
  category: string | null;
  description: string | null;
  host_id: string | null;
  host_device_id: string | null;
  host_org_id?: string | null;
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
  discoverable_on_map: boolean | null;
  require_preapproval: boolean | null;
  feed_paused: boolean | null;
  checkin_ttl_minutes: number | null;
  last_cleared_at: string | null;
  active: boolean | null;
  ends_at: string | null;
  created_at: string;
}

export interface RadarSpaceOfferRow {
  id: string;
  space_id: string;
  title: string;
  discount_label: string;
  code: string;
  terms: string;
  active: boolean | null;
  trigger_type: string | null;
  max_redemptions: number | null;
  expires_at: string | null;
  redemptions_count: number | null;
}

export interface RadarCheckinRow {
  space_id: string;
  visitor_key: string;
  device_id: string | null;
  user_id: string | null;
  last_seen_at: string;
  paused_at: string | null;
  expires_at: string | null;
  verified_qr_at: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface RadarCheckinUpsertInput {
  space_id: string;
  visitor_key: string;
  device_id: string | null;
  user_id: string;
  last_seen_at: string;
  paused_at: string | null;
  expires_at: string | null;
  verified_qr_at: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface OpenCheckinGeoBounds {
  openSpaceId: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface RadarProfileSummary {
  first_name: string | null;
  age: number | null;
  gender: GenderOptionDto | null;
  bio: string | null;
  interests: string[];
  photo_url: string | null;
  avatar_mode: "photo" | "cartoon";
}

export interface RadarChatSummary {
  id: string;
  kind: string | null;
  device_a: string | null;
  device_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
  last_activity_at: string;
}

function normalizeTriggerType(raw: string | null | undefined): OfferTriggerTypeDto {
  if (raw === "game_winner" || raw === "puzzle_match" || raw === "general") {
    return raw;
  }
  return "pair_match";
}

export function mapOfferRowToDto(row: RadarSpaceOfferRow): PoolOfferDto {
  return {
    id: row.id,
    title: row.title,
    discountLabel: row.discount_label,
    code: row.code,
    terms: row.terms,
    active: Boolean(row.active),
    triggerType: normalizeTriggerType(row.trigger_type),
    maxRedemptions: row.max_redemptions ?? null,
    expiresAt: row.expires_at ?? null,
    redemptions: row.redemptions_count ?? 0,
  };
}

export interface RadarRepository {
  isUserRadarEnabled?(userId: string): Promise<boolean>;
  ensureOpenSpace(): Promise<RadarSpaceRecord | null>;
  findSpacesByShortIds(shortIds: string[]): Promise<RadarSpaceRecord[]>;
  findSpaceByShortId(shortId: string): Promise<RadarSpaceRecord | null>;
  findSpaceByShortIdIlike(shortId: string): Promise<RadarSpaceRecord | null>;
  findHostedSpaces(userId: string, deviceId: string | null): Promise<RadarSpaceRecord[]>;
  findDiscoverableActiveSpaces(bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }): Promise<RadarSpaceRecord[]>;
  findVerifiedHostOrgIds?(orgIds: string[]): Promise<Set<string>>;
  createSpace(input: {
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
  }): Promise<RadarSpaceRecord>;
  setSpaceActive(spaceId: string, active: boolean): Promise<void>;
  updateSpaceSettings(
    spaceId: string,
    patch: {
      discoverable_on_map?: boolean;
      require_preapproval?: boolean;
      feed_paused?: boolean;
      checkin_ttl_minutes?: number;
      ends_at?: string | null;
    },
  ): Promise<RadarSpaceRecord | null>;
  setSpaceLastCleared(spaceId: string, clearedAtIso: string): Promise<void>;
  deleteSpaceArtifacts(spaceId: string, shortId: string): Promise<{ checkedOutCount: number }>;

  findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow>>;
  findOffersListBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow[]>>;
  findOffersListBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow[]>;
  findOfferBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow | null>;
  findOfferById(offerId: string): Promise<RadarSpaceOfferRow | null>;
  upsertSpaceOffer(
    spaceId: string,
    offer: PoolOfferInputDto,
    options?: { replacePrimary?: boolean },
  ): Promise<RadarSpaceOfferRow | null>;
  deleteSpaceOffer(spaceId: string): Promise<void>;
  deleteSpaceOfferById(spaceId: string, offerId: string): Promise<void>;
  findOfferRedemption(offerId: string, contextKey: string): Promise<boolean>;
  insertOfferRedemption(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<boolean>;
  updateOfferRedemptionsCount(offerId: string, nextCount: number): Promise<void>;
  redeemOfferAtomic(input: {
    offer_id: string;
    space_id: string;
    context_key: string;
    redeemed_by_device: string | null;
    redeemed_by_user: string;
  }): Promise<{ alreadyRedeemed: boolean; redemptions: number }>;

  findUserCheckin(spaceId: string, userId: string): Promise<RadarCheckinRow | null>;
  findUserCheckinsBySpaceIds(
    spaceIds: string[],
    userId: string,
  ): Promise<Map<string, RadarCheckinRow>>;
  upsertCheckin(input: RadarCheckinUpsertInput): Promise<void>;
  upsertCheckinsBatch(inputs: RadarCheckinUpsertInput[]): Promise<void>;
  markCheckinPaused(spaceId: string, userId: string, pausedAtIso: string): Promise<void>;
  deleteUserCheckin(spaceId: string, userId: string): Promise<void>;
  deleteDeviceCheckin(spaceId: string, visitorKey: string): Promise<void>;
  deleteAllSpaceCheckins(spaceId: string): Promise<number>;
  findUserCheckinSpaceIds(userId: string): Promise<string[]>;
  deleteUserCheckinsInSpaces(userId: string, spaceIds: string[]): Promise<void>;
  countLiveCheckins(spaceId: string, sinceIso: string, nowIso?: string): Promise<number>;
  countLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    nowIso?: string,
  ): Promise<Map<string, number>>;
  findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
    nowIso?: string,
    openGeoBounds?: OpenCheckinGeoBounds,
  ): Promise<RadarCheckinRow[]>;

  findProfilesByIds(userIds: string[]): Promise<Map<string, RadarProfileSummary>>;
  findProfileFirstName(userId: string): Promise<string | null>;

  findChatsForParticipant(userId: string, deviceId: string | null): Promise<RadarChatSummary[]>;
  findOutgoingPendingRequestTargets(
    userId: string,
  ): Promise<Array<{ to_device: string | null; to_user: string | null }>>;
  findPendingRequestBetweenUsers(fromUser: string, toUser: string): Promise<{ id: string } | null>;
  createPendingContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string;
    to_user: string;
  }): Promise<{ id: string }>;
  acceptContactRequest(requestId: string): Promise<string>;
  findChatSlotForUser(
    chatId: string,
    userId: string,
    deviceId: string | null,
  ): Promise<"a" | "b">;
  insertChatMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
    createdAtIso: string,
  ): Promise<ChatRealtimeMessage | null>;
  touchChatActivity(chatId: string, lastActivityIso: string): Promise<void>;
  createMutualWaveChat(input: {
    device_a: string;
    device_b: string;
    participant_a_id: string;
    participant_b_id: string;
    bound_at: string;
  }): Promise<{ id: string }>;
}
