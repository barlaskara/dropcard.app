import { z } from "zod";
import { broadcastInboxNotification } from "../../utils/realtime";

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

  const cleanId = data.shortId.trim();
  const variants = Array.from(new Set([cleanId, cleanId.toLowerCase(), cleanId.toUpperCase()]));
  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select("id, kind, owner_device_id, owner_id")
    .in("short_id", variants)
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
    void broadcastInboxNotification({
      deviceIds: [qr.owner_device_id],
      userIds: [qr.owner_id],
      event: {
        id: `contact-accepted-${reverse.id}`,
        type: "contact_accepted",
        title: "Contact request accepted",
        body: "You're now connected — tap to start chatting.",
        url: `/chat/${chatId}`,
        createdAt: new Date().toISOString(),
        chatId,
        requestId: reverse.id,
        senderDeviceId: identity.deviceId,
        senderUserId: identity.userId,
      },
    }).catch(() => {});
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

  const { data: createdReq, error } = await supabaseAdmin
    .from("contact_requests")
    .insert({
      from_device: identity.deviceId,
      to_device: qr.owner_device_id,
      from_user: identity.userId,
      to_user: qr.owner_id,
    })
    .select("id")
    .single();
  if (error) throw createError({ statusCode: 500, statusMessage: "Could not send connect request." });

  void broadcastInboxNotification({
    deviceIds: [qr.owner_device_id],
    userIds: [qr.owner_id],
    event: {
      id: `contact-req-${createdReq?.id ?? `${identity.deviceId}-${Date.now()}`}`,
      type: "contact_request",
      title: "New contact request",
      body: "Someone scanned your personal QR and wants to connect.",
      url: "/chats",
      createdAt: new Date().toISOString(),
      requestId: createdReq?.id,
      kind: "contact",
      senderDeviceId: identity.deviceId,
      senderUserId: identity.userId,
    },
  }).catch(() => {});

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
