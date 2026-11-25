import { z } from "zod";
import { checkDuplicateWithLocation } from "../../../shared/drawcode/geo";
import { hexToBytes, unpackBitmap, checkComplexity } from "../../../shared/drawcode/bitmap";

const hexBitmapSchema = z
  .string()
  .regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding")
  .refine(
    (s) => s.length === 1024 || s.length === 4096,
    "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode",
  );

const schema = z.object({
  message: z.string().trim().min(1).max(280),
  claimLimit: z.number().int().min(1).max(50),
  anonToken: safeAnonTokenSchema.optional(),
  label: z.string().trim().min(1).max(64).optional(),
  doodleHex: hexBitmapSchema.optional(),
  doodleVariantsHex: z.array(hexBitmapSchema).max(5).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(10000).nullable().optional(),
  locationLabel: z.string().trim().max(80).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "sparks:create", 20, 60_000);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid note payload.",
  });

  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await requireIdentity(event, data.anonToken);

  const hasPin = data.lat != null && data.lng != null;
  const radiusM = hasPin ? (data.radiusM ?? 300) : null;

  if (data.doodleHex) {
    const candidateBytes = hexToBytes(data.doodleHex);
    const gridSize = candidateBytes.length === 2048 ? 128 : 64;
    const candidateBitmap = unpackBitmap(candidateBytes, gridSize);
    const complexity = checkComplexity(candidateBitmap, gridSize);
    if (!complexity.valid) {
      throw createError({
        statusCode: 400,
        statusMessage: complexity.error ?? "Hand-drawn bitmap failed ink complexity check.",
      });
    }

    const { data: activeDoodles } = await supabaseAdmin
      .from("qr_codes")
      .select(
        "id, short_id, label, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label, created_at",
      )
      .not("doodle_hex", "is", null)
      .eq("locked", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(500);

    const existingStored = (activeDoodles ?? [])
      .filter((r) => Boolean(r.doodle_hex))
      .map((r) => qrRowToStoredDrawCode(r));

    const dup = checkDuplicateWithLocation(
      candidateBitmap,
      existingStored,
      hasPin
        ? {
            latitude: data.lat!,
            longitude: data.lng!,
            radiusMeters: radiusM ?? 300,
            name: data.locationLabel ?? undefined,
          }
        : undefined,
    );
    if (dup.isDuplicate) {
      // Never expose the existing code's 6-digit ID, title, or location to the caller
      throw createError({
        statusCode: 409,
        statusMessage: hasPin
          ? "This hand-drawn code is too similar to an active note in this area. Add a little extra unique detail and try again."
          : "This hand-drawn code is too similar to an existing active note. Add a little extra unique detail or tag your location to allow local reuse.",
      });
    }
  }

  let shortId = make6DigitCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: existing } = await supabaseAdmin
      .from("qr_codes")
      .select("id")
      .eq("short_id", shortId)
      .maybeSingle();
    if (!existing) break;
    shortId = make6DigitCode();
  }

  const { data: row, error } = await supabaseAdmin
    .from("qr_codes")
    .insert({
      short_id: shortId,
      label: data.label ?? (data.doodleHex ? `DropCode #${shortId}` : `Note #${shortId}`),
      message: data.message,
      claim_limit: data.claimLimit,
      owner_anon_token: identity.anonToken,
      owner_device_id: identity.deviceId,
      owner_id: identity.userId,
      doodle_hex: data.doodleHex ?? null,
      doodle_variants_hex: data.doodleVariantsHex ?? [],
      lat: hasPin ? data.lat! : null,
      lng: hasPin ? data.lng! : null,
      radius_m: radiusM,
      location_label: data.locationLabel ?? null,
    })
    .select(
      "id, short_id, label, message, claim_limit, claims_used, locked, expires_at, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label",
    )
    .single();

  if (error || !row) {
    throw createError({ statusCode: 500, statusMessage: "Failed to create note." });
  }
  if (data.doodleHex && row.doodle_hex !== data.doodleHex) {
    throw createError({
      statusCode: 500,
      statusMessage: "Hand-drawn code bitmap could not be persisted to the database.",
    });
  }

  const { data: pendingChat } = await supabaseAdmin
    .from("chats")
    .insert({
      qr_code_id: row.id,
      anon_token_a: identity.anonToken,
      anon_token_b: null,
      device_a: identity.deviceId,
      device_b: null,
      participant_a_id: identity.userId,
      kind: "note",
      expires_at: row.expires_at,
    })
    .select("id")
    .single();

  if (pendingChat?.id && data.message.trim()) {
    await supabaseAdmin.from("messages").insert({
      chat_id: pendingChat.id,
      sender_slot: "a",
      body: data.message.trim(),
    });
  }

  return { ...row, chatId: pendingChat?.id ?? null };
});
