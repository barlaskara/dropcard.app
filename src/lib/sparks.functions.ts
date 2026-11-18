import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const hexBitmapSchema = z
  .string()
  .regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding")
  .refine(
    (s) => s.length === 1024 || s.length === 4096,
    "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode",
  );
const anonTokenSchema = z.string().min(16).max(128).optional();

// ============================================================================
// CREATE A QR NOTE / DRAWCODE (anonymous-allowed, optional geofence pin)
// ============================================================================
export const createQrNote = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      message: string;
      claimLimit: number;
      anonToken?: string;
      label?: string;
      doodleHex?: string;
      doodleVariantsHex?: string[];
      lat?: number | null;
      lng?: number | null;
      radiusM?: number | null;
      locationLabel?: string | null;
    }) =>
      z
        .object({
          message: z.string().trim().min(1).max(280),
          claimLimit: z.number().int().min(1).max(50),
          anonToken: anonTokenSchema,
          label: z.string().trim().min(1).max(64).optional(),
          doodleHex: hexBitmapSchema.optional(),
          doodleVariantsHex: z.array(hexBitmapSchema).max(5).optional(),
          lat: z.number().min(-90).max(90).nullable().optional(),
          lng: z.number().min(-180).max(180).nullable().optional(),
          radiusM: z.number().int().min(25).max(10000).nullable().optional(),
          locationLabel: z.string().trim().max(80).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { makeShortId, qrRowToStoredDrawCode } = await import("./server-utils");
    const { checkDuplicateWithLocation } = await import("@/lib/drawcode/geo");
    const { hexToBytes, unpackBitmap, checkComplexity } = await import("@/lib/drawcode/bitmap");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const identity = await requireIdentity(data.anonToken);

    const hasPin = data.lat != null && data.lng != null;
    const radiusM = hasPin ? (data.radiusM ?? 300) : null;

    if (data.doodleHex) {
      const candidateBytes = hexToBytes(data.doodleHex);
      const gridSize = candidateBytes.length === 2048 ? 128 : 64;
      const candidateBitmap = unpackBitmap(candidateBytes, gridSize);
      const complexity = checkComplexity(candidateBitmap, gridSize);
      if (!complexity.valid) {
        throw new Error(complexity.error ?? "Hand-drawn bitmap failed ink complexity check.");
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
        throw new Error(
          dup.message ??
            "This hand-drawn spark looks too similar to an active one nearby. Add a little extra detail!",
        );
      }
    }

    let shortId = makeShortId();
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: existing } = await supabaseAdmin
        .from("qr_codes")
        .select("id")
        .eq("short_id", shortId)
        .maybeSingle();
      if (!existing) break;
      shortId = makeShortId(7);
    }

    const { data: row, error } = await supabaseAdmin
      .from("qr_codes")
      .insert({
        short_id: shortId,
        label: data.label ?? `Spark Slip #${shortId.toUpperCase()}`,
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

    if (error || !row) throw new Error(error?.message ?? "Failed to create note");
    if (data.doodleHex && row.doodle_hex !== data.doodleHex) {
      throw new Error("Hand-drawn code bitmap could not be persisted to the database.");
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

// ============================================================================
// MATCH A HAND-DRAWN CODE AGAINST ACTIVE DB SLIPS (WITH GEOFENCE VALIDATION)
// ============================================================================
export const matchDrawCode = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      queryHex: string;
      orientationUncertain?: boolean;
      lat?: number | null;
      lng?: number | null;
      anonToken?: string;
    }) =>
      z
        .object({
          queryHex: hexBitmapSchema,
          orientationUncertain: z.boolean().optional(),
          lat: z.number().min(-90).max(90).nullable().optional(),
          lng: z.number().min(-180).max(180).nullable().optional(),
          anonToken: anonTokenSchema,
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { metresBetween, qrRowToStoredDrawCode } = await import("./server-utils");
    const { findBestMatch } = await import("@/lib/drawcode/findBestMatch");
    const { hexToBytes, unpackBitmap } = await import("@/lib/drawcode/bitmap");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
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

    const title = row.label || `Spark #${row.short_id.toUpperCase()}`;
    const isPinned = row.lat != null && row.lng != null && row.radius_m != null;
    if (isPinned) {
      if (data.lat == null || data.lng == null) {
        return {
          matched: true as const,
          status: "location_required" as const,
          shortId: row.short_id,
          title,
          score: result.bestMatch.score,
          rotation: result.bestMatch.rotation,
          radiusM: row.radius_m!,
          locationLabel: row.location_label ?? null,
        };
      }
      const distanceM = metresBetween(data.lat, data.lng, row.lat!, row.lng!);
      if (distanceM > row.radius_m! + 50) {
        return {
          matched: true as const,
          status: "out_of_range" as const,
          shortId: row.short_id,
          title,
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

// ============================================================================
// CLAIM A QR NOTE / DRAWCODE — scanner lands here, becomes participant B
// ============================================================================
export const claimQrNote = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      shortId: string;
      anonToken?: string;
      lat?: number | null;
      lng?: number | null;
    }) =>
      z
        .object({
          shortId: z.string().min(3).max(16),
          anonToken: anonTokenSchema,
          lat: z.number().min(-90).max(90).nullable().optional(),
          lng: z.number().min(-180).max(180).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { metresBetween } = await import("./server-utils");
    const identity = await requireIdentity(data.anonToken);
    const anonToken = identity.anonToken;

    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("*")
      .eq("short_id", data.shortId)
      .maybeSingle();

    if (!qr) throw new Error("This note no longer exists or has expired.");
    if (qr.kind === "contact")
      throw new Error("That's a personal code — use Scan to send a connect request.");
    if (qr.locked) throw new Error("This note was locked by its creator.");
    if (new Date(qr.expires_at).getTime() < Date.now()) {
      const { cleanupQrNote } = await import("./cleanup.server");
      await cleanupQrNote(qr.id);
      throw new Error("This note has expired.");
    }

    const isOwner =
      qr.owner_anon_token === anonToken ||
      (identity.deviceId != null && qr.owner_device_id === identity.deviceId) ||
      (identity.userId != null && qr.owner_id === identity.userId);

    if (!isOwner && qr.lat != null && qr.lng != null && qr.radius_m != null) {
      if (data.lat == null || data.lng == null) {
        throw new Error(
          `Location check required: enable GPS within ${qr.radius_m} m of this spot to open this spark.`,
        );
      }
      const dist = metresBetween(data.lat, data.lng, qr.lat, qr.lng);
      if (dist > qr.radius_m + 50) {
        throw new Error(
          `You're about ${dist} m away. Move within ${qr.radius_m} m of ${qr.location_label || "this spot"} to unlock.`,
        );
      }
    }

    const { slotFor } = await import("./server-utils");
    const { data: existing } = await supabaseAdmin
      .from("chats")
      .select(
        "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at",
      )
      .eq("qr_code_id", qr.id)
      .order("created_at", { ascending: true });

    const mine = existing?.find((c) => slotFor(c, identity) !== null);
    if (mine) {
      return {
        chatId: mine.id,
        role: slotFor(mine, identity) ?? ("b" as const),
      };
    }

    const pending = existing?.find(
      (c) => c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
    );

    if (isOwner) {
      if (pending) {
        return { chatId: pending.id, role: "a" as const };
      }
      if (existing && existing.length > 0) {
        return { chatId: existing[0].id, role: "a" as const };
      }
    }

    if (pending && !isOwner) {
      const bothSignedIn = Boolean(pending.participant_a_id && identity.userId);
      const { error: bindErr } = await supabaseAdmin
        .from("chats")
        .update({
          anon_token_b: anonToken,
          device_b: identity.deviceId,
          participant_b_id: identity.userId,
          ...(bothSignedIn && !pending.bound_at ? { bound_at: new Date().toISOString() } : {}),
        })
        .eq("id", pending.id);
      if (bindErr) throw new Error(bindErr.message);

      await supabaseAdmin
        .from("qr_codes")
        .update({ claims_used: (qr.claims_used ?? 0) + 1 })
        .eq("id", qr.id);

      if (qr.owner_device_id || qr.owner_id) {
        const { notifyDevicesPush } = await import("./push.server");
        void notifyDevicesPush({
          deviceIds: [qr.owner_device_id],
          userIds: [qr.owner_id],
          payload: {
            title: "Someone joined your Spark!",
            body: `Your Spark "${qr.label ?? qr.short_id}" just opened a 48h chat.`,
            url: `/chat/${pending.id}`,
            tag: `chat-${pending.id}`,
          },
        }).catch(() => {});
      }

      return { chatId: pending.id, role: "b" as const };
    }

    if ((existing?.length ?? 0) >= qr.claim_limit) {
      throw new Error("This note has already reached its claim limit.");
    }

    const ownerToken = qr.owner_anon_token ?? anonToken;
    const { data: chat, error } = await supabaseAdmin
      .from("chats")
      .insert({
        qr_code_id: qr.id,
        anon_token_a: ownerToken,
        anon_token_b: isOwner ? null : anonToken,
        device_a: qr.owner_device_id ?? null,
        device_b: isOwner ? null : identity.deviceId,
        participant_a_id: qr.owner_id ?? (isOwner ? identity.userId : null),
        participant_b_id: isOwner ? null : identity.userId,
        kind: "note",
        expires_at: qr.expires_at,
      })
      .select("id")
      .single();
    if (error || !chat) throw new Error(error?.message ?? "Could not open chat.");

    if (qr.message?.trim()) {
      await supabaseAdmin.from("messages").insert({
        chat_id: chat.id,
        sender_slot: "a",
        body: qr.message.trim(),
      });
    }

    if (!isOwner) {
      await supabaseAdmin
        .from("qr_codes")
        .update({ claims_used: (qr.claims_used ?? 0) + 1 })
        .eq("id", qr.id);

      if (qr.owner_device_id || qr.owner_id) {
        const { notifyDevicesPush } = await import("./push.server");
        void notifyDevicesPush({
          deviceIds: [qr.owner_device_id],
          userIds: [qr.owner_id],
          payload: {
            title: "Someone joined your Spark!",
            body: `Your Spark "${qr.label ?? qr.short_id}" just opened a 48h chat.`,
            url: `/chat/${chat.id}`,
            tag: `chat-${chat.id}`,
          },
        }).catch(() => {});
      }
    }

    return { chatId: chat.id, role: isOwner ? ("a" as const) : ("b" as const) };
  });
