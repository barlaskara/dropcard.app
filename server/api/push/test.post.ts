import { z } from "zod";

const schema = z.object({ anonToken: z.string().min(16).max(128).optional() });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  if (!identity.deviceId && !identity.userId) {
    throw createError({ statusCode: 400, statusMessage: "Device identity isn't ready yet." });
  }
  const res = await notifyDevicesPush({
    deviceIds: [identity.deviceId],
    userIds: [identity.userId],
    payload: {
      title: "Matchbox Notifications Ready",
      body: "You'll receive instant alerts when new messages or mutual matches arrive.",
      url: "/chats",
      tag: "matchbox-test",
    },
  });
  return { sent: res.sent };
});
