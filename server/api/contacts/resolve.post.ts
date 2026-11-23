import { z } from "zod";
import { normalizeNoteLabel } from "../../../shared/matchbox/noteLabel";

const schema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "contacts:resolve", 30, 60_000);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await resolveIdentity(event, data.anonToken);

  const cleanId = data.shortId.trim();
  const variants = Array.from(new Set([cleanId, cleanId.toLowerCase(), cleanId.toUpperCase()]));
  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select(
      "id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked, short_id, lat, lng, radius_m",
    )
    .in("short_id", variants)
    .maybeSingle();
  if (!qr) throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });

  const kind = (qr.kind ?? "note") as "note" | "contact";
  if (kind === "note") {
    if (qr.expires_at && new Date(qr.expires_at).getTime() <= Date.now()) {
      await cleanupQrNote(qr.id, { pruneExpiredDevices: true });
      throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });
    }
    const mine =
      (!!identity.deviceId && qr.owner_device_id === identity.deviceId) ||
      (!!identity.anonToken && qr.owner_anon_token === identity.anonToken) ||
      (!!identity.userId && qr.owner_id === identity.userId);
    const isLocationPinned = qr.lat != null && qr.lng != null && qr.radius_m != null;

    // Privacy: do not reveal the secret note body of a location-pinned note to non-owners before GPS verification
    return {
      kind,
      message: mine || !isLocationPinned ? qr.message : null,
      label: normalizeNoteLabel(qr.label) ?? null,
      doodleHex: mine || !isLocationPinned ? (qr.doodle_hex ?? null) : null,
      expiresAt: qr.expires_at ?? null,
      mine,
      locationLocked: !mine && isLocationPinned,
      displayName: null,
      shortId: qr.short_id,
    };
  }

  const mine = !!identity.deviceId && qr.owner_device_id === identity.deviceId;
  let displayName: string | null = null;
  if (qr.owner_id) {
    const { data: p } = await supabaseAdmin
      .from("profiles")
      .select("first_name")
      .eq("id", qr.owner_id)
      .maybeSingle();
    displayName = p?.first_name ?? null;
  }
  return {
    kind,
    message: null,
    label: null,
    doodleHex: null,
    expiresAt: null,
    mine,
    locationLocked: false,
    displayName,
  };
});
