import type { AvatarCustomConfig, Identity } from "../identity/types";
import type { ThemeName } from "@dropnote/ui/tokens";

export type { AvatarCustomConfig, Identity, ThemeName };

export type PoolId = string;

export type PoolCategory = "cafe" | "festival" | "party" | "uni" | "bar" | "event" | "other";

export const POOL_CATEGORY_LABELS: Record<PoolCategory, string> = {
  cafe: "Café · Bistro",
  festival: "Folk Festival",
  party: "Organized Party",
  uni: "Uni · Campus",
  bar: "Bar · Lounge",
  event: "Public Event",
  other: "Shared Space",
};

export type GenderOption = "woman" | "man" | "nonbinary" | "other";

export const GENDER_LABELS: Record<GenderOption, string> = {
  woman: "Woman",
  man: "Man",
  nonbinary: "Non-binary",
  other: "Other",
};

export interface RadarLocation {
  /** Coarse latitude rounded to 2 decimal places (~1.1 km privacy grid) */
  lat: number;
  /** Coarse longitude rounded to 2 decimal places (~1.1 km privacy grid) */
  lng: number;
  label: string;
  detectedAt?: number | undefined;
}

/** Rounds a coordinate strictly to 2 decimal places (~1.1 km accuracy) to protect exact addresses. */
export function roundCoarseCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

export interface SharedSpaceRef {
  id: string;
  name: string;
}

export interface DropSlot {
  slotId: string;
  status: "active" | "inactive" | "expired" | string;
  label?: string;
  message?: string;
  doodleHex?: string | null;
  doodleVariantsHex?: string[];
  claims?: number;
  createdAt?: number;
  lat?: number | null;
  lng?: number | null;
  radiusM?: number | null;
  locationLabel?: string;
}

export interface RadarFilters {
  genders: GenderOption[];
  minAge: number;
  maxAge: number;
}

export interface RadarBalance {
  waveRemaining: number;
  waveTotal: number;
  nextWaveRefundAt: number | null;
  dmRemaining: number;
  dmTotal: number;
  nextDmRefundAt: number | null;
  activeMatchCount?: number;
}

export type OfferTriggerType = "pair_match" | "game_winner" | "puzzle_match" | "general";

export interface PoolOffer {
  id?: string;
  /** Short headline e.g. "2-for-1 Drinks Together" */
  title: string;
  /** Compact badge e.g. "20% OFF" or "2-for-1" */
  discountLabel: string;
  /** Counter / stall redemption code e.g. "LINDEN-PAIR" */
  code: string;
  /** Order-together verification note for guests & staff */
  terms: string;
  active: boolean;
  triggerType?: OfferTriggerType;
  maxRedemptions?: number | null;
  expiresAt?: string | null;
  /** Counter tracking how many matched pairs redeemed this offer */
  redemptions: number;
}

export interface MatchPool {
  id: string;
  name: string;
  kind: "gps" | "space";
  category?: PoolCategory | undefined;
  blurb: string;
  hostedByMe?: boolean | undefined;
  active: boolean;
  createdAt: number;
  lat?: number | null | undefined;
  lng?: number | null | undefined;
  radiusM?: number | undefined;
  discoverableOnMap?: boolean | undefined;
  requirePreapproval?: boolean | undefined;
  feedPaused?: boolean | undefined;
  checkinTtlMinutes?: number | undefined;
  endsAt?: string | null | undefined;
  offer?: PoolOffer | undefined;
  offers?: PoolOffer[] | undefined;
  /** Server-reported live visitor count (combined cleanly in poolLiveCount) */
  remoteVisitors?: number | undefined;
}

export function buildPoolJoinUrl(
  pool: Pick<MatchPool, "id" | "name" | "category" | "offer">,
  origin?: string,
) {
  const params = new URLSearchParams();
  if (pool.name) params.set("name", pool.name);
  if (pool.category) params.set("cat", pool.category);
  if (pool.offer?.active) {
    params.set("offer", pool.offer.title);
    params.set("disc", pool.offer.discountLabel);
    params.set("code", pool.offer.code);
  }
  const path = `/join/${encodeURIComponent(pool.id)}?${params.toString()}`;
  return origin ? `${origin}${path}` : path;
}

export type RadarView = "swipe" | "grid";

export type PresenceState = "active" | "idle" | "left";

export interface Peer {
  id: string;
  avatarSeed: string;
  avatarMode?: "photo" | "cartoon" | undefined;
  photoUrl?: string | null | undefined;
  avatarConfig?: AvatarCustomConfig | null | undefined;
  displayHint: string;
  age?: number | null | undefined;
  gender?: GenderOption | null | undefined;
  bio?: string | null | undefined;
  interests?: string[] | undefined;
  caption: string;
  pool: PoolId;
  presence: PresenceState;
  anonymity: number;
  registered: boolean;
  distanceKm?: number | null | undefined;
  locationLabel?: string | null | undefined;
  /** Active spaces shared between the viewer and this peer */
  sharedSpaces?: SharedSpaceRef[] | undefined;
  /** Legacy local-only field; never populated from server before mutual match. */
  sentYouWave?: boolean | undefined;
  alreadySentByMe?: boolean | undefined;
  dmSentByMe?: boolean | undefined;
  mutualChatId?: string | null | undefined;
  lastSeenAt: number;
}

export type WaveStatus = "sent" | "accepted" | "refunded" | "declined";

export interface WaveRecord {
  id: string;
  peerId: string;
  sentAt: number;
  status: WaveStatus;
  note?: string | undefined;
  kind: "wave" | "request";
}

export type MatchStatus = "active" | "pending" | "expired" | "closed";

export interface MatchRecord {
  id: string;
  peerId: string;
  createdAt: number;
  status: MatchStatus;
  threadId?: string | undefined;
  lastMessageAt?: number | undefined;
}

export interface PresenceSetup {
  /** Primary / fallback pool id (first active space or "open") */
  pool: PoolId;
  /** Spaces the user belongs to (always includes "open") */
  joinedSpaceIds?: PoolId[] | undefined;
  /** Subset of joinedSpaceIds where user presence is currently Visible (symmetric) */
  activeSpaceIds?: PoolId[] | undefined;
  view: RadarView | "auto";
  caption: string;
  anonymity: number;
  showPhoto: boolean;
  checkedInAt?: number | undefined;
  location?: RadarLocation | null | undefined;
  radiusKm?: number | undefined;
  filters?: RadarFilters | undefined;
}

export type ReportReason =
  | "harassment"
  | "sexual-content"
  | "spam"
  | "impersonation"
  | "other";

export const REPORT_REASONS: { id: ReportReason; label: string; hint: string }[] = [
  { id: "harassment", label: "Harassment or threats", hint: "Aggressive, hostile or intimidating messages." },
  { id: "sexual-content", label: "Unwanted sexual content", hint: "Explicit messages or images you did not ask for." },
  { id: "spam", label: "Spam or scam", hint: "Selling, links, or an attempt to move you off DropNote." },
  { id: "impersonation", label: "Pretending to be someone else", hint: "Claiming an identity that isn't theirs." },
  { id: "other", label: "Something else", hint: "Tell us in your own words." },
];

export type ReportTargetKind = "peer" | "thread";

export interface ReportRecord {
  id: string;
  targetId: string;
  targetKind: ReportTargetKind;
  reason: ReportReason;
  note?: string | undefined;
  at: number;
  blocked: boolean;
}

export interface RemovedSpaceNotice {
  id: PoolId;
  name: string;
  removedAt: number;
  reason: "deleted" | "expired";
}

export interface AppState {
  version: number;
  /** Peer ids and chat ids you blocked. */
  blocked: string[];
  reports: ReportRecord[];
  theme: ThemeName;
  onboarded: boolean;
  identity: Identity | null;
  presence: PresenceSetup;
  pools: MatchPool[];
  /** Spaces closed/removed by their host that checked out this member, awaiting UI dismissal */
  removedSpaces?: RemovedSpaceNotice[] | undefined;
  peers: Peer[];
  waves: WaveRecord[];
  matches: MatchRecord[];
  /** Keys formatted as `${poolId}:${contextId}` redeemed by this device */
  redeemedOfferKeys?: string[] | undefined;
}

export const WAVE_ALLOWANCE = 10;
export const DM_ALLOWANCE = 3;
export const MAX_ACTIVE_MATCHES = 5;
export const WAVE_REFUND_MS = 24 * 60 * 60 * 1000;
export const DM_REFUND_MS = 24 * 60 * 60 * 1000;
export const MATCH_EXPIRY_MS = 48 * 60 * 60 * 1000;
export const MAX_RADAR_RADIUS_KM = 50;
export const DEFAULT_RADAR_RADIUS_KM = 15;
export const DEFAULT_MIN_AGE = 18;
export const DEFAULT_MAX_AGE = 99;
export const DEFAULT_CHECKIN_TTL_MINUTES = 180;
