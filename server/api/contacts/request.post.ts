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

  let targetDeviceId = qr?.owner_device_id ?? null;
  if (qr && !targetDeviceId && qr.owner_id) {
    const { data: ownerDev } = await supabaseAdmin
      .from("devices")
      .select("id")
      .eq("user_id", qr.owner_id)
      .order("last_seen_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    targetDeviceId = ownerDev?.id ?? null;
  }

  if (!qr || (!targetDeviceId && !qr.owner_id)) {
    throw createError({ statusCode: 404, statusMessage: "That personal code is no longer active." });
  }
  if (
    targetDeviceId === identity.deviceId ||
    (identity.userId != null && qr.owner_id === identity.userId)
  ) {
    throw createError({ statusCode: 400, statusMessage: "That's your own code." });
  }
  if (!targetDeviceId) {
    throw createError({ statusCode: 404, statusMessage: "That personal code is no longer active." });
  }

  const existingChat = await findContactChat(identity.deviceId, targetDeviceId, {
    userX: identity.userId,
    userY: qr.owner_id,
  });
  if (existingChat) return { status: "connected" as const, chatId: existingChat };

  let reverseReq: { id: string } | null = null;
  if (identity.userId && qr.owner_id) {
    const { data: reverseByUser } = await supabaseAdmin
      .from("contact_requests")
      .select("id")
      .eq("from_user", qr.owner_id)
      .eq("to_user", identity.userId)
      .eq("status", "pending")
      .maybeSingle();
    reverseReq = reverseByUser;
  }
  if (!reverseReq) {
    const { data: reverseByDevice } = await supabaseAdmin
      .from("contact_requests")
      .select("id")
      .eq("from_device", targetDeviceId)
      .eq("to_device", identity.deviceId)
      .eq("status", "pending")
      .maybeSingle();
    reverseReq = reverseByDevice;
  }

  if (reverseReq) {
    const chatId = await acceptRequest(reverseReq.id, { accepterDeviceId: identity.deviceId });
    void broadcastInboxNotification({
      deviceIds: [targetDeviceId],
      userIds: [qr.owner_id],
      event: {
        id: `contact-accepted-${reverseReq.id}`,
        type: "contact_accepted",
        title: "Contact request accepted",
        body: "You're now connected — tap to start chatting.",
        url: `/chat/${chatId}`,
        createdAt: new Date().toISOString(),
        chatId,
        requestId: reverseReq.id,
        senderDeviceId: identity.deviceId,
        senderUserId: identity.userId,
      },
    }).catch(() => {});
    return { status: "connected" as const, chatId };
  }

  if (identity.userId && qr.owner_id) {
    const { data: minePendingByUser } = await supabaseAdmin
      .from("contact_requests")
      .select("id")
      .eq("from_user", identity.userId)
      .eq("to_user", qr.owner_id)
      .eq("status", "pending")
      .maybeSingle();
    if (minePendingByUser) return { status: "pending" as const, chatId: null };
  }

  const { data: minePending } = await supabaseAdmin
    .from("contact_requests")
    .select("id")
    .eq("from_device", identity.deviceId)
    .eq("to_device", targetDeviceId)
    .eq("status", "pending")
    .maybeSingle();
  if (minePending) return { status: "pending" as const, chatId: null };

  const { data: createdReq, error } = await supabaseAdmin
    .from("contact_requests")
    .insert({
      from_device: identity.deviceId,
      to_device: targetDeviceId,
      from_user: identity.userId,
      to_user: qr.owner_id,
    })
    .select("id")
    .single();
  if (error) throw createError({ statusCode: 500, statusMessage: "Could not send connect request." });

  void broadcastInboxNotification({
    deviceIds: [targetDeviceId],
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
    deviceIds: [targetDeviceId],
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
