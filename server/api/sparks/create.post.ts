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
  anonToken: z.string().min(16).max(128).optional(),
  label: z.string().trim().min(1).max(64).optional(),
  doodleHex: hexBitmapSchema.optional(),
  doodleVariantsHex: z.array(hexBitmapSchema).max(5).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(10000).nullable().optional(),
  locationLabel: z.string().trim().max(80).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  const raw = await readBody(event);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: parsed.error.issues[0]?.message || "Invalid spark payload.",
    });
  }
  const data = parsed.data;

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
      throw createError({
        statusCode: 409,
        statusMessage:
          dup.message ??
          "This hand-drawn spark looks too similar to an active one nearby. Add a little extra detail!",
      });
    }
  }

  let shortId = make6DigitCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: existing } = await supabaseAdmin
      .from("qr_codes")
      .select("id")
      .or(`short_id.eq.${shortId},code.eq.${shortId},approval_code.eq.${shortId}`)
      .maybeSingle();
    if (!existing) break;
    shortId = make6DigitCode();
  }

  const { data: row, error } = await supabaseAdmin
    .from("qr_codes")
    .insert({
      short_id: shortId,
      code: shortId,
      approval_code: shortId,
      label: data.label ?? `Spark Slip #${shortId}`,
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
      "id, short_id, code, approval_code, label, message, claim_limit, claims_used, locked, expires_at, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label",
    )
    .single();

  if (error || !row) {
    throw createError({ statusCode: 500, statusMessage: error?.message ?? "Failed to create note" });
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
