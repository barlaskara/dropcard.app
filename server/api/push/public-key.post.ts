export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "push:public-key", 60, 60_000);
  const { publicKey } = await getVapidConfig();
  return { publicKey };
});
