import { z } from "zod";
import { findBestMatch } from "../../../shared/drawcode/findBestMatch";
import { hexToBytes, unpackBitmap } from "../../../shared/drawcode/bitmap";
import { normalizeNoteLabel } from "../../../shared/matchbox/noteLabel";

const hexBitmapSchema = z
  .string()
  .regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding")
  .refine(
    (s) => s.length === 1024 || s.length === 4096,
    "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode",
  );

const schema = z.object({
  queryHex: hexBitmapSchema,
  orientationUncertain: z.boolean().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "sparks:match", 60, 60_000);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid match request.",
  });
  void maybeRunScheduledCleanup().catch(() => {});

  const { data: rows } = await supabaseAdmin
    .from("qr_codes")
    .select(
      "id, short_id, label, message, doodle_hex, doodle_variants_hex, claims_used, claim_limit, locked, expires_at, created_at, lat, lng, radius_m, location_label",
    )
    .not("doodle_hex", "is", null)
    .eq("locked", false)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(500);

  const activeRows = (rows ?? []).filter(
    (r) => Boolean(r.doodle_hex) && (r.claims_used ?? 0) < (r.claim_limit ?? 1),
  );
  if (activeRows.length === 0) {
    return { matched: false as const, status: "no_match" as const };
  }

  const candidates = activeRows.map((r) => qrRowToStoredDrawCode(r, true));
  const queryBitmap = unpackBitmap(hexToBytes(data.queryHex), 64);
  const result = findBestMatch(queryBitmap, candidates, Boolean(data.orientationUncertain));
  if (!result.matched || !result.bestMatch) {
    return { matched: false as const, status: result.status };
  }

  const row = activeRows.find((r) => r.short_id === result.bestMatch!.codeId);
  if (!row) {
    return { matched: false as const, status: "no_match" as const };
  }

  const title = normalizeNoteLabel(row.label) || `Note #${row.short_id.toUpperCase()}`;
  const isPinned = row.lat != null && row.lng != null && row.radius_m != null;
  if (isPinned) {
    if (data.lat == null || data.lng == null) {
      // Do NOT leak the 6-digit shortId or title before GPS proximity is verified
      return {
        matched: true as const,
        status: "location_required" as const,
        title: "Location-Pinned Note",
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m!,
        locationLabel: row.location_label ?? null,
      };
    }
    const distanceM = metresBetween(data.lat, data.lng, row.lat!, row.lng!);
    if (distanceM > row.radius_m! + 50) {
      // Do NOT leak the 6-digit shortId or title while out of range
      return {
        matched: true as const,
        status: "out_of_range" as const,
        title: "Location-Pinned Note",
        score: result.bestMatch.score,
        rotation: result.bestMatch.rotation,
        radiusM: row.radius_m!,
        distanceM,
        locationLabel: row.location_label ?? null,
      };
    }

    return {
      matched: true as const,
      status: "unlocked" as const,
      shortId: row.short_id,
      title,
      message: row.message,
      score: result.bestMatch.score,
      rotation: result.bestMatch.rotation,
      radiusM: row.radius_m!,
      distanceM,
      locationLabel: row.location_label ?? null,
    };
  }

  return {
    matched: true as const,
    status: "unlocked" as const,
    shortId: row.short_id,
    title,
    message: row.message,
    score: result.bestMatch.score,
    rotation: result.bestMatch.rotation,
    radiusM: null,
    distanceM: null,
    locationLabel: null,
  };
});
