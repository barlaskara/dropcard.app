import { z } from "zod";

const jwkSchema = z
  .object({
    kty: z.string(),
    crv: z.string(),
    x: z.string(),
    y: z.string(),
  })
  .passthrough();

const schema = z.object({
  publicKeyJwk: jwkSchema,
  platform: z.string().max(64).optional(),
  legacyAnonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "device:register", 15, 60_000);
  const data = await readValidatedBodySafe(event, schema);
  const anonToken = data.legacyAnonToken ?? `${crypto.randomUUID()}.${crypto.randomUUID()}`;

  const { data: device, error } = await supabaseAdmin
    .from("devices")
    .insert({
      public_key_jwk: data.publicKeyJwk as never,
      platform: data.platform ?? null,
      legacy_anon_token: anonToken,
    })
    .select("id")
    .single();
  if (error || !device) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not register this device.",
    });
  }

  const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });

  return { deviceId: device.id, nonce };
});
