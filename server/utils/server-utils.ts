import { hexToBytes } from "../../shared/drawcode/bitmap";
import { haversineDistanceMeters } from "../../shared/drawcode/geo";
import type { StoredDrawCode } from "../../shared/drawcode/types";
import { normalizeNoteLabel } from "../../shared/matchbox/noteLabel";
import type { Identity } from "./identity";

const SHORT_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export const FAR_FUTURE = "2999-01-01T00:00:00.000Z";

export function makeShortId(len = 6): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += SHORT_ID_ALPHABET[bytes[i]! % SHORT_ID_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a clean 6-digit numeric approval/unlock code (100000 - 999999).
 */
export function make6DigitCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0]! % 900000));
}

export function metresBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return Math.round(
    haversineDistanceMeters(
      { latitude: lat1, longitude: lng1 },
      { latitude: lat2, longitude: lng2 },
    ),
  );
}

export type ChatSlots = {
  device_a: string | null;
  device_b: string | null;
  anon_token_a: string | null;
  anon_token_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
};

export function slotFor(chat: ChatSlots, identity: Identity): "a" | "b" | null {
  if (chat.participant_a_id != null) {
    if (identity.userId && chat.participant_a_id === identity.userId) return "a";
  } else {
    if (identity.deviceId && chat.device_a === identity.deviceId) return "a";
    if (identity.anonToken && chat.anon_token_a === identity.anonToken) return "a";
  }

  if (chat.participant_b_id != null) {
    if (identity.userId && chat.participant_b_id === identity.userId) return "b";
  } else {
    if (identity.deviceId && chat.device_b === identity.deviceId) return "b";
    if (identity.anonToken && chat.anon_token_b === identity.anonToken) return "b";
  }

  return null;
}

const SAFE_POSTGREST_VALUE = /^[a-zA-Z0-9._:-]{1,128}$/;

export function isSafePostgrestValue(val: string | null | undefined): val is string {
  return typeof val === "string" && SAFE_POSTGREST_VALUE.test(val);
}

export function chatParticipantOrFilters(identity: Identity): string[] {
  const ors: string[] = [];
  if (isSafePostgrestValue(identity.deviceId)) {
    ors.push(`device_a.eq.${identity.deviceId}`, `device_b.eq.${identity.deviceId}`);
  }
  if (isSafePostgrestValue(identity.userId)) {
    ors.push(`participant_a_id.eq.${identity.userId}`, `participant_b_id.eq.${identity.userId}`);
  }
  if (isSafePostgrestValue(identity.anonToken)) {
    ors.push(`anon_token_a.eq.${identity.anonToken}`, `anon_token_b.eq.${identity.anonToken}`);
  }
  return ors;
}

export function isSpaceHost(
  space: { short_id?: string | null; host_id: string | null; host_device_id: string | null },
  identity: Identity,
): boolean {
  if (space.short_id === "open") return false;
  if (space.host_id != null) {
    return identity.userId != null && space.host_id === identity.userId;
  }
  if (space.host_device_id != null) {
    return identity.deviceId != null && space.host_device_id === identity.deviceId;
  }
  return false;
}

export function qrRowToStoredDrawCode(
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
