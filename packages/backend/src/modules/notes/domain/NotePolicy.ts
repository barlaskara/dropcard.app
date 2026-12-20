import { normalizeNoteLabel } from "@dropnote/contracts";
import { haversineDistanceMeters, hexToBytes, type StoredDrawCode } from "@dropnote/vision-core";
import type { ActorIdentity } from "../../../kernel/context";
import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  toChatRetentionMs,
} from "../../chats/domain/ChatPolicy";
export {
  hasSlotLeft,
  isChatPendingUnjoined,
  isChatRecordExpired,
  resolveChatSlot,
  shouldDeleteNoteQrOnLeave,
} from "../../chats/domain/ChatPolicy";

export const GPS_UNLOCK_TOLERANCE_M = 50;
export const NOTE_UNCLAIMED_TTL_MS = toChatRetentionMs(
  DEFAULT_CHAT_RETENTION_CONFIG,
).pendingNoteDeleteMs;

export interface NoteRecord {
  id: string;
  short_id: string;
  kind?: string | null;
  label: string | null;
  message: string | null;
  claim_limit: number;
  claims_used: number | null;
  locked: boolean;
  expires_at: string;
  created_at: string;
  owner_anon_token: string | null;
  owner_device_id: string | null;
  owner_id: string | null;
  doodle_hex: string | null;
  doodle_variants_hex: string[] | null;
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
  location_label: string | null;
}

export interface NoteChatRecord {
  id: string;
  kind: string | null;
  qr_code_id: string | null;
  anon_token_a: string | null;
  anon_token_b: string | null;
  device_a: string | null;
  device_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
  bound_at: string | null;
  expires_at: string | null;
  last_activity_at: string | null;
  keep_a?: boolean | null;
  keep_b?: boolean | null;
  left_a_at?: string | null;
  left_b_at?: string | null;
  archived_a_at?: string | null;
  archived_b_at?: string | null;
  unarchived_a_at?: string | null;
  unarchived_b_at?: string | null;
  created_at?: string;
}

export type GeoGateResult =
  | { status: "ok"; distanceM: number | null }
  | { status: "location_required" }
  | { status: "out_of_range"; distanceM: number };

/**
 * Generates a clean 6-digit numeric unlock code (100000 - 999999).
 */
export function make6DigitCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0]! % 900000));
}

export function isNoteOwner(
  note: Pick<NoteRecord, "owner_id" | "owner_device_id" | "owner_anon_token">,
  actor: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
): boolean {
  if (note.owner_id != null) {
    return Boolean(actor.userId && note.owner_id === actor.userId);
  }
  return (
    (actor.anonToken != null && note.owner_anon_token === actor.anonToken) ||
    (actor.deviceId != null && note.owner_device_id === actor.deviceId)
  );
}

export function isNoteExpired(
  note: Pick<NoteRecord, "expires_at">,
  nowMs = Date.now(),
): boolean {
  if (!note.expires_at) return false;
  const ts = Date.parse(note.expires_at);
  return Number.isFinite(ts) && ts <= nowMs;
}

export function evaluateGeoGate(
  note: Pick<NoteRecord, "lat" | "lng" | "radius_m">,
  coords?: { lat?: number | null; lng?: number | null },
): GeoGateResult {
  if (note.lat == null || note.lng == null || note.radius_m == null) {
    return { status: "ok", distanceM: null };
  }
  if (coords?.lat == null || coords?.lng == null) {
    return { status: "location_required" };
  }
  const distanceM = Math.round(
    haversineDistanceMeters(
      { latitude: coords.lat, longitude: coords.lng },
      { latitude: note.lat, longitude: note.lng },
    ),
  );
  if (distanceM > note.radius_m + GPS_UNLOCK_TOLERANCE_M) {
    return { status: "out_of_range", distanceM };
  }
  return { status: "ok", distanceM };
}

export function noteRowToStoredDrawCode(
  row: {
    id: string;
    short_id: string;
    label: string | null;
    doodle_hex: string | null;
    doodle_variants_hex?: string[] | null;
    message?: string | null;
    claims_used?: number | null;
    created_at: string;
    lat: number | null;
    lng: number | null;
    radius_m: number | null;
    location_label: string | null;
  },
  useShortIdAsId = false,
): StoredDrawCode {
  const primary = hexToBytes(row.doodle_hex!);
  const variants = (row.doodle_variants_hex ?? [])
    .filter(Boolean)
    .map((hex) => hexToBytes(hex));

  return {
    id: useShortIdAsId ? row.short_id : row.id,
    title: normalizeNoteLabel(row.label) || `Note #${row.short_id.toUpperCase()}`,
    bitmap: primary,
    ...(variants.length > 0 ? { variants } : {}),
    payload: row.message ?? "",
    kind: "text",
    scan_count: row.claims_used ?? 0,
    created_at: row.created_at,
    updated_at: row.created_at,
    location:
      row.lat != null && row.lng != null
        ? {
            latitude: row.lat,
            longitude: row.lng,
            radiusMeters: row.radius_m ?? 300,
            name: row.location_label ?? undefined,
          }
        : undefined,
  };
}
