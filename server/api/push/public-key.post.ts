export default defineEventHandler(async () => {
  const { publicKey } = await getVapidConfig();
  return { publicKey };
});
