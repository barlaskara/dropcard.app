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
      "id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked, short_id, lat, lng, radius_m, location_label",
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
      qr.owner_id != null
        ? Boolean(identity.userId && qr.owner_id === identity.userId)
        : (Boolean(identity.deviceId) && qr.owner_device_id === identity.deviceId) ||
          (Boolean(identity.anonToken) && qr.owner_anon_token === identity.anonToken);
    const isLocationPinned = qr.lat != null && qr.lng != null && qr.radius_m != null;

    let existingChatId: string | null = null;
    if (identity.anonToken || identity.deviceId || identity.userId) {
      const { data: existingChats } = await supabaseAdmin
        .from("chats")
        .select(
          "id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, expires_at, last_activity_at",
        )
        .eq("qr_code_id", qr.id);
      const nowMs = Date.now();
      for (const c of existingChats ?? []) {
        if (isChatExpired(c, nowMs)) continue;
        if (slotFor(c, identity) !== null) {
          existingChatId = c.id;
          break;
        }
      }
    }

    // Privacy: do not reveal the secret note body of a location-pinned note to non-owners before GPS verification
    return {
      kind,
      message: mine || !isLocationPinned ? qr.message : null,
      label: normalizeNoteLabel(qr.label) ?? null,
      doodleHex: mine || !isLocationPinned ? (qr.doodle_hex ?? null) : null,
      expiresAt: qr.expires_at ?? null,
      mine,
      locationLocked: !mine && isLocationPinned,
      radiusM: isLocationPinned ? qr.radius_m : null,
      locationLabel: isLocationPinned ? (qr.location_label ?? null) : null,
      displayName: null,
      shortId: qr.short_id,
      existingChatId,
      requestPending: false,
    };
  }

  const mine =
    qr.owner_id != null
      ? Boolean(identity.userId && qr.owner_id === identity.userId) ||
        (Boolean(identity.deviceId) && qr.owner_device_id === identity.deviceId && identity.userId === qr.owner_id)
      : Boolean(identity.deviceId) && qr.owner_device_id === identity.deviceId;

  let displayName: string | null = null;
  if (qr.owner_id) {
    const { data: p } = await supabaseAdmin
      .from("profiles")
      .select("first_name")
      .eq("id", qr.owner_id)
      .maybeSingle();
    displayName = p?.first_name ?? null;
  }

  let existingChatId: string | null = null;
  let requestPending = false;
  if (!mine && (identity.deviceId || identity.userId) && (qr.owner_device_id || qr.owner_id)) {
    existingChatId = await findContactChat(identity.deviceId, qr.owner_device_id, {
      userX: identity.userId,
      userY: qr.owner_id,
    });
    if (!existingChatId) {
      if (identity.userId && qr.owner_id) {
        const { data: pendingByUser } = await supabaseAdmin
          .from("contact_requests")
          .select("id")
          .eq("from_user", identity.userId)
          .eq("to_user", qr.owner_id)
          .eq("status", "pending")
          .maybeSingle();
        requestPending = Boolean(pendingByUser);
      }
      if (!requestPending && identity.deviceId && qr.owner_device_id) {
        const { data: pendingReq } = await supabaseAdmin
          .from("contact_requests")
          .select("id")
          .eq("from_device", identity.deviceId)
          .eq("to_device", qr.owner_device_id)
          .eq("status", "pending")
          .maybeSingle();
        requestPending = Boolean(pendingReq);
      }
    }
  }

  return {
    kind,
    message: null,
    label: null,
    doodleHex: null,
    expiresAt: null,
    mine,
    locationLocked: false,
    radiusM: null,
    locationLabel: null,
    displayName,
    shortId: qr.short_id,
    existingChatId,
    requestPending,
  };
});
