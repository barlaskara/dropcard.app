import type { ActorIdentity } from "../../../kernel/context";

export const CONTACT_CODE_LENGTH = 7;
export const FAR_FUTURE_ISO = "2099-01-01T00:00:00.000Z";
export const STALE_CONTACT_REQUEST_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const SHORT_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeShortId(len = CONTACT_CODE_LENGTH): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += SHORT_ID_ALPHABET[bytes[i]! % SHORT_ID_ALPHABET.length];
  }
  return out;
}

export function buildShortIdVariants(shortId: string): string[] {
  const cleanId = shortId.trim();
  return Array.from(new Set([cleanId, cleanId.toLowerCase(), cleanId.toUpperCase()]));
}

export function isNoteQrOwner(
  qr: {
    owner_id: string | null;
    owner_device_id: string | null;
    owner_anon_token: string | null;
  },
  actor: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
): boolean {
  if (qr.owner_id != null) {
    return Boolean(actor.userId && qr.owner_id === actor.userId);
  }
  return (
    (Boolean(actor.deviceId) && qr.owner_device_id === actor.deviceId) ||
    (Boolean(actor.anonToken) && qr.owner_anon_token === actor.anonToken)
  );
}

export function isContactQrOwner(
  qr: {
    owner_id: string | null;
    owner_device_id: string | null;
  },
  actor: Pick<ActorIdentity, "userId" | "deviceId">,
): boolean {
  if (qr.owner_id != null) {
    return (
      Boolean(actor.userId && qr.owner_id === actor.userId) ||
      (Boolean(actor.deviceId) &&
        qr.owner_device_id === actor.deviceId &&
        actor.userId === qr.owner_id)
    );
  }
  return Boolean(actor.deviceId && qr.owner_device_id === actor.deviceId);
}

export function isRequestRecipient(
  req: { to_device: string | null; to_user: string | null },
  actor: Pick<ActorIdentity, "deviceId" | "userId">,
): boolean {
  if (req.to_user != null) {
    return Boolean(actor.userId && req.to_user === actor.userId);
  }
  return Boolean(actor.deviceId && req.to_device === actor.deviceId);
}

export function isRequestStale(createdAtIso: string, nowMs: number): boolean {
  const createdTs = Date.parse(createdAtIso);
  return Number.isFinite(createdTs) && createdTs <= nowMs - STALE_CONTACT_REQUEST_TTL_MS;
}
