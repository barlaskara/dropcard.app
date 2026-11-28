import type { GenderOptionDto, PoolOfferDto, PoolOfferInputDto } from "@dropnote/contracts";
import type { ChatRealtimeMessage } from "@dropnote/contracts";

export interface RadarSpaceRecord {
  id: string;
  short_id: string;
  name: string;
  category: string | null;
  description: string | null;
  host_id: string | null;
  host_device_id: string | null;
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
  redemptions_count: number | null;
}

export interface RadarCheckinRow {
  space_id: string;
  visitor_key: string;
  device_id: string | null;
  user_id: string | null;
  last_seen_at: string;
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
  expires_at: string | null;
  last_activity_at: string;
}

export function mapOfferRowToDto(row: RadarSpaceOfferRow): PoolOfferDto {
  return {
    title: row.title,
    discountLabel: row.discount_label,
    code: row.code,
    terms: row.terms,
    active: Boolean(row.active),
    redemptions: row.redemptions_count ?? 0,
  };
}

export interface RadarRepository {
  ensureOpenSpace(): Promise<{ id: string; active: boolean } | null>;
  findSpacesByShortIds(shortIds: string[]): Promise<RadarSpaceRecord[]>;
  findSpaceByShortId(shortId: string): Promise<RadarSpaceRecord | null>;
  findSpaceByShortIdIlike(shortId: string): Promise<RadarSpaceRecord | null>;
  findHostedSpaces(userId: string, deviceId: string | null): Promise<RadarSpaceRecord[]>;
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
  }): Promise<RadarSpaceRecord>;
  setSpaceActive(spaceId: string, active: boolean): Promise<void>;
  deleteSpaceArtifacts(spaceId: string, shortId: string): Promise<{ checkedOutCount: number }>;

  findOffersBySpaceIds(spaceIds: string[]): Promise<Map<string, RadarSpaceOfferRow>>;
  findOfferBySpaceId(spaceId: string): Promise<RadarSpaceOfferRow | null>;
  upsertSpaceOffer(spaceId: string, offer: PoolOfferInputDto): Promise<RadarSpaceOfferRow | null>;
  deleteSpaceOffer(spaceId: string): Promise<void>;
  findOfferRedemption(spaceId: string, contextKey: string): Promise<boolean>;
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

  upsertCheckin(input: {
    space_id: string;
    visitor_key: string;
    device_id: string | null;
    user_id: string;
    last_seen_at: string;
  }): Promise<void>;
  deleteUserCheckin(spaceId: string, userId: string): Promise<void>;
  deleteDeviceCheckin(spaceId: string, visitorKey: string): Promise<void>;
  deleteAllSpaceCheckins(spaceId: string): Promise<void>;
  findUserCheckinSpaceIds(userId: string): Promise<string[]>;
  deleteUserCheckinsInSpaces(userId: string, spaceIds: string[]): Promise<void>;
  countLiveCheckins(spaceId: string, sinceIso: string): Promise<number>;
  findLiveCheckinsBySpaceIds(
    spaceIds: string[],
    sinceIso: string,
    limit: number,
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
  createMutualHiChat(input: {
    device_a: string;
    device_b: string;
    participant_a_id: string;
    participant_b_id: string;
    anon_token_a: string | null;
    anon_token_b: string;
    bound_at: string;
  }): Promise<{ id: string }>;
}
