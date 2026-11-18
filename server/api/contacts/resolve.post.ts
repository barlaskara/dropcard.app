import { z } from "zod";

const schema = z.object({
  shortId: z.string().min(3).max(16),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await resolveIdentity(event, data.anonToken);

  const cleanId = data.shortId.trim();
  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select("id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked, short_id, code, approval_code")
    .or(`short_id.ilike.${cleanId},code.eq.${cleanId},approval_code.eq.${cleanId}`)
    .maybeSingle();
  if (!qr) throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });

  const kind = (qr.kind ?? "note") as "note" | "contact";
  if (kind === "note") {
    if (qr.expires_at && new Date(qr.expires_at).getTime() < Date.now()) {
      await cleanupQrNote(qr.id);
      throw createError({ statusCode: 404, statusMessage: "That code doesn't exist any more." });
    }
    const mine =
      (!!identity.deviceId && qr.owner_device_id === identity.deviceId) ||
      (!!identity.anonToken && qr.owner_anon_token === identity.anonToken) ||
      (!!identity.userId && qr.owner_id === identity.userId);
    return {
      kind,
      message: qr.message,
      label: qr.label ?? null,
      doodleHex: qr.doodle_hex ?? null,
      expiresAt: qr.expires_at ?? null,
      mine,
      displayName: null,
      shortId: qr.short_id,
      approvalCode: qr.approval_code || qr.code || qr.short_id,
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
    displayName,
  };
});
