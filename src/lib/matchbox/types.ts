import type { Identity } from "@/lib/identity/types";

export type { Identity };

export type ThemeName = "night" | "ember" | "brutal" | "paper" | "mint" | "playful" | "editorial";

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

export interface PoolOffer {
  /** Short headline e.g. "2-for-1 Drinks Together" */
  title: string;
  /** Compact badge e.g. "20% OFF" or "2-for-1" */
  discountLabel: string;
  /** Counter / stall redemption code e.g. "LINDEN-PAIR" */
  code: string;
  /** Order-together verification note for guests & staff */
  terms: string;
  active: boolean;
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
  offer?: PoolOffer | undefined;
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
  displayHint: string;
  caption: string;
  pool: PoolId;
  presence: PresenceState;
  anonymity: number;
  registered: boolean;
  /** Peer already sent you a Hi (so your Hi becomes mutual immediately). */
  sentYouHi: boolean;
  lastSeenAt: number;
}

export type HiStatus = "sent" | "accepted" | "refunded" | "declined";

export interface HiRecord {
  id: string;
  peerId: string;
  sentAt: number;
  status: HiStatus;
  note?: string | undefined;
  kind: "hi" | "request";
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
  pool: PoolId;
  view: RadarView | "auto";
  caption: string;
  anonymity: number;
  showPhoto: boolean;
  checkedInAt?: number | undefined;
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
  { id: "spam", label: "Spam or scam", hint: "Selling, links, or an attempt to move you off Matchbox." },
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
  peers: Peer[];
  his: HiRecord[];
  matches: MatchRecord[];
  /** Keys formatted as `${poolId}:${contextId}` redeemed by this device */
  redeemedOfferKeys?: string[] | undefined;
}

export const HI_ALLOWANCE = 10;
export const MAX_ACTIVE_MATCHES = 5;
export const HI_REFUND_MS = 24 * 60 * 60 * 1000;
export const MATCH_EXPIRY_MS = 48 * 60 * 60 * 1000;
