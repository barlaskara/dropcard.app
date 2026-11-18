export default defineEventHandler(async (event) => {
  const identity = await resolveIdentity(event);
  return { deviceId: identity.deviceId, userId: identity.userId, hasSession: !!identity.deviceId };
});
