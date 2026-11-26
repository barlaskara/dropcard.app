import { pushTestInputSchema } from "@dropnote/contracts";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, pushTestInputSchema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  if (!identity.deviceId && !identity.userId) {
    throw createError({ statusCode: 400, statusMessage: "Device identity isn't ready yet." });
  }
  const res = await notifyDevicesPush({
    deviceIds: [identity.deviceId],
    userIds: [identity.userId],
    payload: {
      title: "DropNote Notifications Ready",
      body: "You'll receive instant alerts when new messages or mutual matches arrive.",
      url: "/chats",
      tag: "dropnote-test",
    },
  });
  return { sent: res.sent };
});
