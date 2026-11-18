import { z } from "zod";

const schema = z.object({
  requestId: z.string().uuid(),
  accept: z.boolean(),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);

  const { data: req } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, from_user, to_device, status")
    .eq("id", data.requestId)
    .maybeSingle();
  if (!req || req.to_device !== identity.deviceId) {
    throw createError({ statusCode: 404, statusMessage: "Request not found." });
  }
  if (req.status !== "pending") {
    throw createError({ statusCode: 409, statusMessage: "That request was already handled." });
  }

  if (!data.accept) {
    await supabaseAdmin
      .from("contact_requests")
      .update({ status: "ignored" })
      .eq("id", req.id);
    return { status: "ignored" as const, chatId: null };
  }

  const chatId = await acceptRequest(req.id);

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
