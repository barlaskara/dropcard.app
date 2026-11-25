import { z } from "zod";
import { broadcastInboxNotification } from "../../utils/realtime";

const schema = z.object({
  requestId: z.string().uuid(),
  accept: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);

  const { data: req } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, from_user, to_device, to_user, status")
    .eq("id", data.requestId)
    .maybeSingle();
  const isRecipient =
    !!req &&
    ((!!identity.deviceId && req.to_device === identity.deviceId) ||
      (!!identity.userId && req.to_user === identity.userId));
  if (!isRecipient) {
    throw createError({ statusCode: 404, statusMessage: "Request not found." });
  }
  if (req.status !== "pending") {
    throw createError({ statusCode: 409, statusMessage: "That request was already handled." });
  }

  if (!data.accept) {
    await supabaseAdmin
      .from("contact_requests")
      .update({ status: "ignored", updated_at: new Date().toISOString() })
      .eq("id", req.id);
    return { status: "ignored" as const, chatId: null };
  }

  const chatId = await acceptRequest(req.id, {
    accepterDeviceId: identity.deviceId,
  });

  void broadcastInboxNotification({
    deviceIds: [req.from_device],
    userIds: [req.from_user],
    event: {
      id: `contact-accepted-${req.id}`,
      type: "contact_accepted",
      title: "Contact request accepted",
      body: "You're now connected — tap to start chatting.",
      url: `/chat/${chatId}`,
      createdAt: new Date().toISOString(),
      chatId,
      requestId: req.id,
      senderDeviceId: identity.deviceId,
      senderUserId: identity.userId,
    },
  }).catch(() => {});

  void notifyDevicesPush({
    deviceIds: [req.from_device],
    userIds: [req.from_user],
    payload: {
      title: "Contact request accepted",
      body: "You're now connected — tap to start chatting.",
      url: `/chat/${chatId}`,
      tag: `chat-${chatId}`,
    },
  }).catch(() => {});

  return { status: "connected" as const, chatId };
});
