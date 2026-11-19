import { z } from "zod";

const schema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "contacts:request", 20, 60_000);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }

  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select("id, kind, owner_device_id, owner_id")
    .eq("short_id", data.shortId)
    .eq("kind", "contact")
    .maybeSingle();
  if (!qr?.owner_device_id) {
    throw createError({ statusCode: 404, statusMessage: "That personal code is no longer active." });
  }
  if (qr.owner_device_id === identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own code." });
  }

  const existingChat = await findContactChat(identity.deviceId, qr.owner_device_id);
  if (existingChat) return { status: "connected" as const, chatId: existingChat };

  const { data: reverse } = await supabaseAdmin
    .from("contact_requests")
    .select("id")
    .eq("from_device", qr.owner_device_id)
    .eq("to_device", identity.deviceId)
    .eq("status", "pending")
    .maybeSingle();
  if (reverse) {
    const chatId = await acceptRequest(reverse.id);
    return { status: "connected" as const, chatId };
  }

  const { data: minePending } = await supabaseAdmin
    .from("contact_requests")
    .select("id")
    .eq("from_device", identity.deviceId)
    .eq("to_device", qr.owner_device_id)
    .eq("status", "pending")
    .maybeSingle();
  if (minePending) return { status: "pending" as const, chatId: null };

  const { error } = await supabaseAdmin.from("contact_requests").insert({
    from_device: identity.deviceId,
    to_device: qr.owner_device_id,
    from_user: identity.userId,
    to_user: qr.owner_id,
  });
  if (error) throw createError({ statusCode: 500, statusMessage: "Could not send connect request." });

  void notifyDevicesPush({
    deviceIds: [qr.owner_device_id],
    userIds: [qr.owner_id],
    payload: {
      title: "New contact request",
      body: "Someone scanned your personal QR and wants to connect.",
      url: "/chats",
      tag: `contact-req-${identity.deviceId}`,
    },
  }).catch(() => {});

  return { status: "pending" as const, chatId: null };
});
