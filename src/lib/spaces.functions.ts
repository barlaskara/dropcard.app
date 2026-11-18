import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const anonTokenSchema = z.string().min(16).max(128).optional();

const PoolOfferInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  discountLabel: z.string().trim().min(1).max(24),
  code: z.string().trim().min(2).max(24),
  terms: z.string().trim().min(1).max(160),
  active: z.boolean().default(true),
});

interface DevicePresenceMeta {
  mb_p: 1;
  caption?: string;
  anonymity?: number;
  avatarSeed?: string;
  displayHint?: string;
  hiTo?: string[];
}

function parseDevicePresence(raw: string | null | undefined): DevicePresenceMeta {
  if (!raw) return { mb_p: 1 };
  try {
    const parsed = JSON.parse(raw) as Partial<DevicePresenceMeta>;
    if (parsed && typeof parsed === "object" && parsed.mb_p === 1) {
      return {
        mb_p: 1,
        caption: typeof parsed.caption === "string" ? parsed.caption.slice(0, 60) : undefined,
        anonymity:
          typeof parsed.anonymity === "number"
            ? Math.max(0, Math.min(1, parsed.anonymity))
            : undefined,
        avatarSeed: typeof parsed.avatarSeed === "string" ? parsed.avatarSeed : undefined,
        displayHint: typeof parsed.displayHint === "string" ? parsed.displayHint : undefined,
        hiTo: Array.isArray(parsed.hiTo)
          ? parsed.hiTo.filter((x): x is string => typeof x === "string").slice(-50)
          : [],
      };
    }
  } catch {
    // Plain device label string
  }
  return { mb_p: 1 };
}

function serializeDevicePresence(meta: DevicePresenceMeta): string {
  return JSON.stringify({
    mb_p: 1,
    ...(meta.caption !== undefined ? { caption: meta.caption.slice(0, 60) } : {}),
    ...(meta.anonymity !== undefined ? { anonymity: meta.anonymity } : {}),
    ...(meta.avatarSeed ? { avatarSeed: meta.avatarSeed.slice(0, 64) } : {}),
    ...(meta.displayHint ? { displayHint: meta.displayHint.slice(0, 32) } : {}),
    ...(meta.hiTo && meta.hiTo.length > 0 ? { hiTo: meta.hiTo.slice(-50) } : {}),
  });
}

function spaceSlug(name: string, randomSuffix: string) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return `${base || "space"}-${randomSuffix}`;
}

async function ensureOpenSpaceRow(
  supabaseAdmin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"],
) {
  const { data: existing } = await supabaseAdmin
    .from("spaces")
    .select("id, active")
    .eq("short_id", "open")
    .maybeSingle();
  if (existing) return existing;

  const { data: created } = await supabaseAdmin
    .from("spaces")
    .insert({
      short_id: "open",
      name: "Nearby · Open",
      category: "other",
      description: "Everyone nearby with presence switched on.",
      active: true,
    })
    .select("id, active")
    .maybeSingle();

  return created ?? null;
}

async function findOwnedSpaceOrNull(
  shortId: string,
  anonToken: string | undefined,
  forbiddenMessage: string,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { resolveIdentity } = await import("./identity.server");
  const { isSpaceHost } = await import("./server-utils");
  const identity = await resolveIdentity(anonToken);

  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select("id, host_id, host_device_id")
    .eq("short_id", shortId)
    .maybeSingle();

  if (!space) return null;
  if (!isSpaceHost(space, identity)) throw new Error(forbiddenMessage);
  return { supabaseAdmin, space };
}

// ============================================================================
// HOST MODE, RADAR PRESENCE & COUPONS (ANONYMOUS DEVICES + ACCOUNTS)
// ============================================================================
export const listPoolsSnapshot = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const identity = await resolveIdentity(data.anonToken);

    const { data: spacesRows } = await supabaseAdmin
      .from("spaces")
      .select(
        "id, short_id, name, category, description, host_id, host_device_id, lat, lng, radius_m, active, ends_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);

    const spaces = spacesRows ?? [];
    if (spaces.length === 0) return { pools: [] };

    const spaceIds = spaces.map((s) => s.id);
    const { data: offerRows } = await supabaseAdmin
      .from("space_offers")
      .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
      .in("space_id", spaceIds);

    const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: checkinRows } = await supabaseAdmin
      .from("pool_checkins")
      .select("space_id, visitor_key, last_seen_at")
      .in("space_id", spaceIds)
      .gte("last_seen_at", sinceIso);

    const offersBySpace = new Map((offerRows ?? []).map((o) => [o.space_id, o]));
    const liveCounts = new Map<string, number>();
    for (const c of checkinRows ?? []) {
      liveCounts.set(c.space_id, (liveCounts.get(c.space_id) ?? 0) + 1);
    }

    const pools = spaces
      .filter((s) => {
        const isHost =
          (identity.userId != null && s.host_id === identity.userId) ||
          (identity.deviceId != null && s.host_device_id === identity.deviceId);
        const notExpired = !s.ends_at || new Date(s.ends_at).getTime() > Date.now();
        return isHost || (s.active && notExpired);
      })
      .map((s) => {
        const offer = offersBySpace.get(s.id);
        const hostedByMe =
          s.short_id !== "open" &&
          ((identity.userId != null && s.host_id === identity.userId) ||
            (identity.deviceId != null && s.host_device_id === identity.deviceId));
        return {
          id: s.short_id,
          dbId: s.id,
          name: s.name,
          category: (s.category || "other") as string,
          blurb: s.description || "Hosted space · scan the printed QR to join.",
          hostedByMe,
          active: Boolean(s.active),
          createdAt: new Date(s.created_at).getTime(),
          liveVisitors: liveCounts.get(s.id) ?? 0,
          offer: offer
            ? {
                title: offer.title,
                discountLabel: offer.discount_label,
                code: offer.code,
                terms: offer.terms,
                active: Boolean(offer.active),
                redemptions: offer.redemptions_count ?? 0,
              }
            : undefined,
        };
      });

    return { pools };
  });

export const createHostedPool = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      shortId?: string;
      name: string;
      category?: string;
      blurb?: string;
      lat?: number | null;
      lng?: number | null;
      radiusM?: number;
      anonToken?: string;
      offer?: z.infer<typeof PoolOfferInputSchema> | null;
    }) =>
      z
        .object({
          shortId: z.string().trim().min(2).max(40).optional(),
          name: z.string().trim().min(2).max(60),
          category: z.string().trim().max(24).optional(),
          blurb: z.string().trim().max(240).optional(),
          lat: z.number().min(-90).max(90).nullable().optional(),
          lng: z.number().min(-180).max(180).nullable().optional(),
          radiusM: z.number().int().min(25).max(5000).optional(),
          anonToken: anonTokenSchema,
          offer: PoolOfferInputSchema.nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const { makeShortId } = await import("./server-utils");
    const identity = await resolveIdentity(data.anonToken);

    const chosenSlug = data.shortId?.trim() || spaceSlug(data.name, makeShortId(4));

    const { data: spaceRow, error } = await supabaseAdmin
      .from("spaces")
      .insert({
        short_id: chosenSlug,
        name: data.name,
        category: data.category ?? "other",
        description:
          data.blurb?.trim() ||
          "Hosted space · scan the printed table QR or enter the space code to check in.",
        host_id: identity.userId ?? null,
        host_device_id: identity.deviceId ?? null,
        lat: data.lat ?? null,
        lng: data.lng ?? null,
        radius_m: data.radiusM ?? 300,
        active: true,
      })
      .select("id, short_id, name, category, description, active, created_at")
      .single();

    if (error || !spaceRow) {
      throw new Error(error?.message ?? "Could not create hosted pool.");
    }

    let createdOffer:
      | {
          title: string;
          discountLabel: string;
          code: string;
          terms: string;
          active: boolean;
          redemptions: number;
        }
      | undefined;

    if (data.offer) {
      const { data: offerRow, error: offerErr } = await supabaseAdmin
        .from("space_offers")
        .insert({
          space_id: spaceRow.id,
          title: data.offer.title,
          discount_label: data.offer.discountLabel,
          code: data.offer.code.toUpperCase(),
          terms: data.offer.terms,
          active: data.offer.active,
        })
        .select("title, discount_label, code, terms, active, redemptions_count")
        .single();

      if (!offerErr && offerRow) {
        createdOffer = {
          title: offerRow.title,
          discountLabel: offerRow.discount_label,
          code: offerRow.code,
          terms: offerRow.terms,
          active: Boolean(offerRow.active),
          redemptions: offerRow.redemptions_count ?? 0,
        };
      }
    }

    return {
      pool: {
        id: spaceRow.short_id,
        dbId: spaceRow.id,
        name: spaceRow.name,
        category: spaceRow.category,
        blurb: spaceRow.description ?? "",
        hostedByMe: true,
        active: Boolean(spaceRow.active),
        createdAt: new Date(spaceRow.created_at).getTime(),
        offer: createdOffer,
      },
    };
  });

export const updateHostedPoolOffer = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      shortId: string;
      offer: z.infer<typeof PoolOfferInputSchema> | null;
      anonToken?: string;
    }) =>
      z
        .object({
          shortId: z.string().trim().min(2).max(40),
          offer: PoolOfferInputSchema.nullable(),
          anonToken: anonTokenSchema,
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const owned = await findOwnedSpaceOrNull(
      data.shortId,
      data.anonToken,
      "Only the host of this pool can edit its coupon.",
    );
    if (!owned) return { ok: true, persisted: false };
    const { supabaseAdmin, space } = owned;

    if (!data.offer) {
      await supabaseAdmin.from("space_offers").delete().eq("space_id", space.id);
      return { ok: true, persisted: true };
    }

    const { data: existingOffer } = await supabaseAdmin
      .from("space_offers")
      .select("id")
      .eq("space_id", space.id)
      .maybeSingle();

    const payload = {
      title: data.offer.title,
      discount_label: data.offer.discountLabel,
      code: data.offer.code.toUpperCase(),
      terms: data.offer.terms,
      active: data.offer.active,
    };

    if (existingOffer) {
      await supabaseAdmin.from("space_offers").update(payload).eq("id", existingOffer.id);
    } else {
      await supabaseAdmin.from("space_offers").insert({ space_id: space.id, ...payload });
    }

    return { ok: true, persisted: true };
  });

export const toggleHostedPoolActive = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; active: boolean; anonToken?: string }) =>
    z
      .object({
        shortId: z.string().trim().min(2).max(40),
        active: z.boolean(),
        anonToken: anonTokenSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const owned = await findOwnedSpaceOrNull(
      data.shortId,
      data.anonToken,
      "Only the host of this pool can toggle its status.",
    );
    if (!owned) return { ok: true };
    await owned.supabaseAdmin.from("spaces").update({ active: data.active }).eq("id", owned.space.id);
    return { ok: true };
  });

export const deleteHostedPool = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; anonToken?: string }) =>
    z.object({ shortId: z.string().trim().min(2).max(40), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const owned = await findOwnedSpaceOrNull(
      data.shortId,
      data.anonToken,
      "Only the host of this pool can delete it.",
    );
    if (!owned) return { ok: true };
    const { cleanupPoolArtifacts } = await import("./cleanup.server");
    await cleanupPoolArtifacts(owned.space.id);
    return { ok: true };
  });

export const checkInHostedPool = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      shortId: string;
      anonToken?: string;
      caption?: string;
      anonymity?: number;
      avatarSeed?: string;
      displayHint?: string;
    }) =>
      z
        .object({
          shortId: z.string().trim().min(2).max(40),
          anonToken: anonTokenSchema,
          caption: z.string().max(60).optional(),
          anonymity: z.number().min(0).max(1).optional(),
          avatarSeed: z.string().max(64).optional(),
          displayHint: z.string().max(32).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const identity = await resolveIdentity(data.anonToken);

    let space: { id: string; active: boolean } | null = null;
    if (data.shortId === "open") {
      space = await ensureOpenSpaceRow(supabaseAdmin);
    } else {
      const { data: found } = await supabaseAdmin
        .from("spaces")
        .select("id, active")
        .eq("short_id", data.shortId)
        .maybeSingle();
      space = found ?? null;
    }

    if (!space || !space.active) {
      return { ok: false as const, liveVisitors: 0 };
    }

    if (
      identity.deviceId &&
      (data.caption !== undefined ||
        data.anonymity !== undefined ||
        data.avatarSeed !== undefined ||
        data.displayHint !== undefined)
    ) {
      const { data: dev } = await supabaseAdmin
        .from("devices")
        .select("label")
        .eq("id", identity.deviceId)
        .maybeSingle();
      const current = parseDevicePresence(dev?.label);
      const nextLabel = serializeDevicePresence({
        ...current,
        ...(data.caption !== undefined ? { caption: data.caption } : {}),
        ...(data.anonymity !== undefined ? { anonymity: data.anonymity } : {}),
        ...(data.avatarSeed !== undefined ? { avatarSeed: data.avatarSeed } : {}),
        ...(data.displayHint !== undefined ? { displayHint: data.displayHint } : {}),
      });
      await supabaseAdmin.from("devices").update({ label: nextLabel }).eq("id", identity.deviceId);
    }

    const visitorKey = identity.deviceId
      ? `device:${identity.deviceId}`
      : identity.userId
        ? `user:${identity.userId}`
        : identity.anonToken
          ? `anon:${identity.anonToken.slice(0, 24)}`
          : null;

    if (visitorKey) {
      await supabaseAdmin.from("pool_checkins").upsert(
        {
          space_id: space.id,
          visitor_key: visitorKey,
          device_id: identity.deviceId ?? null,
          user_id: identity.userId ?? null,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "space_id,visitor_key" },
      );
    }

    const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { count } = await supabaseAdmin
      .from("pool_checkins")
      .select("visitor_key", { count: "exact", head: true })
      .eq("space_id", space.id)
      .gte("last_seen_at", sinceIso);

    return { ok: true as const, liveVisitors: count ?? 1 };
  });

export const listSpacePeers = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; anonToken?: string }) =>
    z.object({ shortId: z.string().trim().min(2).max(40), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const identity = await resolveIdentity(data.anonToken);

    const { data: space } = await supabaseAdmin
      .from("spaces")
      .select("id, active")
      .eq("short_id", data.shortId)
      .maybeSingle();
    if (!space || !space.active) return { peers: [] };

    const myVisitorKey = identity.deviceId
      ? `device:${identity.deviceId}`
      : identity.userId
        ? `user:${identity.userId}`
        : identity.anonToken
          ? `anon:${identity.anonToken.slice(0, 24)}`
          : null;

    const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: rows } = await supabaseAdmin
      .from("pool_checkins")
      .select("visitor_key, device_id, user_id, last_seen_at")
      .eq("space_id", space.id)
      .gte("last_seen_at", sinceIso)
      .order("last_seen_at", { ascending: false })
      .limit(60);

    const others = (rows ?? []).filter(
      (r) =>
        r.visitor_key !== myVisitorKey &&
        (!identity.deviceId || r.device_id !== identity.deviceId) &&
        Boolean(r.device_id),
    );
    if (others.length === 0) return { peers: [] };

    const deviceIds = Array.from(
      new Set([
        ...(identity.deviceId ? [identity.deviceId] : []),
        ...others.map((o) => o.device_id).filter((x): x is string => Boolean(x)),
      ]),
    );
    const { data: deviceRows } = await supabaseAdmin
      .from("devices")
      .select("id, label, user_id")
      .in("id", deviceIds);

    const devMap = new Map((deviceRows ?? []).map((d) => [d.id, d]));
    const myMeta = identity.deviceId ? parseDevicePresence(devMap.get(identity.deviceId)?.label) : null;
    const myHiSet = new Set(myMeta?.hiTo ?? []);

    const userIds = Array.from(
      new Set(others.map((o) => o.user_id).filter((x): x is string => Boolean(x))),
    );
    const nameMap = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, first_name")
        .in("id", userIds);
      for (const p of profs ?? []) {
        if (p.first_name) nameMap.set(p.id, p.first_name);
      }
    }

    // Also resolve existing active chats between me and these peers
    const mutualChatByDevice = new Map<string, string>();
    if (identity.deviceId) {
      const { data: myChats } = await supabaseAdmin
        .from("chats")
        .select("id, device_a, device_b, expires_at")
        .or(`device_a.eq.${identity.deviceId},device_b.eq.${identity.deviceId}`);
      const nowMs = Date.now();
      for (const c of myChats ?? []) {
        if (c.expires_at && new Date(c.expires_at).getTime() < nowMs) continue;
        const otherDev = c.device_a === identity.deviceId ? c.device_b : c.device_a;
        if (otherDev) mutualChatByDevice.set(otherDev, c.id);
      }
    }

    const peers = others.map((row) => {
      const targetId = row.device_id as string;
      const dev = devMap.get(targetId);
      const meta = parseDevicePresence(dev?.label);
      const profileName = row.user_id ? nameMap.get(row.user_id) : undefined;
      const theyHiMe = Boolean(identity.deviceId && (meta.hiTo ?? []).includes(identity.deviceId));
      const mutualChatId = mutualChatByDevice.get(targetId) ?? null;
      const idleMs = Date.now() - new Date(row.last_seen_at).getTime();

      return {
        id: targetId,
        avatarSeed: meta.avatarSeed || targetId,
        displayHint: profileName || meta.displayHint || `Visitor #${targetId.slice(0, 4).toUpperCase()}`,
        caption: meta.caption || "Checked into this space",
        pool: data.shortId,
        presence: (idleMs > 10 * 60 * 1000 ? "idle" : "active") as "active" | "idle",
        anonymity: meta.anonymity ?? 0.2,
        registered: Boolean(row.user_id),
        sentYouHi: theyHiMe,
        alreadySentByMe: myHiSet.has(targetId),
        mutualChatId,
        lastSeenAt: new Date(row.last_seen_at).getTime(),
      };
    });

    return { peers };
  });

export const sendSpaceHi = createServerFn({ method: "POST" })
  .inputValidator((d: { toDeviceId: string; anonToken?: string }) =>
    z.object({ toDeviceId: z.string().uuid(), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const identity = await requireIdentity(data.anonToken);
    if (!identity.deviceId) {
      throw new Error("Setting up your device identity — try again in a second.");
    }
    if (identity.deviceId === data.toDeviceId) {
      throw new Error("That's your own device.");
    }

    const { data: devs } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, label, legacy_anon_token")
      .in("id", [identity.deviceId, data.toDeviceId]);

    const me = devs?.find((d) => d.id === identity.deviceId);
    const peer = devs?.find((d) => d.id === data.toDeviceId);
    if (!me || !peer) {
      throw new Error("That visitor is no longer in range.");
    }

    const myMeta = parseDevicePresence(me.label);
    const nextHiTo = Array.from(new Set([...(myMeta.hiTo ?? []), data.toDeviceId]));
    await supabaseAdmin
      .from("devices")
      .update({ label: serializeDevicePresence({ ...myMeta, hiTo: nextHiTo }) })
      .eq("id", me.id);

    const peerMeta = parseDevicePresence(peer.label);
    const isMutual = (peerMeta.hiTo ?? []).includes(me.id);
    if (!isMutual) {
      return { status: "sent" as const, chatId: null as string | null };
    }

    // Check for existing active chat between these two devices
    const { data: existingChats } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, expires_at")
      .or(`device_a.eq.${me.id},device_b.eq.${me.id}`);

    const nowMs = Date.now();
    const existing = (existingChats ?? []).find(
      (c) =>
        (c.device_a === peer.id || c.device_b === peer.id) &&
        (!c.expires_at || new Date(c.expires_at).getTime() > nowMs),
    );
    if (existing) {
      return { status: "mutual" as const, chatId: existing.id };
    }

    const { data: createdChat, error } = await supabaseAdmin
      .from("chats")
      .insert({
        kind: "note",
        device_a: me.id,
        device_b: peer.id,
        participant_a_id: me.user_id ?? null,
        participant_b_id: peer.user_id ?? null,
        anon_token_a: me.legacy_anon_token ?? identity.anonToken,
        anon_token_b: peer.legacy_anon_token ?? `device:${peer.id}`,
        bound_at: me.user_id && peer.user_id ? new Date().toISOString() : null,
      })
      .select("id")
      .single();

    if (error || !createdChat) {
      throw new Error(error?.message ?? "Could not open mutual chat.");
    }

    const { notifyDevicesPush } = await import("./push.server");
    void notifyDevicesPush({
      deviceIds: [peer.id],
      userIds: [peer.user_id],
      payload: {
        title: "It's a mutual Hi!",
        body: "Someone nearby said Hi back — tap to open your 48h chat.",
        url: `/chat/${createdChat.id}`,
        tag: `chat-${createdChat.id}`,
      },
    }).catch(() => {});

    return { status: "mutual" as const, chatId: createdChat.id };
  });

export const redeemHostedPoolOffer = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; contextKey: string; anonToken?: string }) =>
    z
      .object({
        shortId: z.string().trim().min(2).max(40),
        contextKey: z.string().trim().min(1).max(80),
        anonToken: anonTokenSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const identity = await resolveIdentity(data.anonToken);

    const { data: space } = await supabaseAdmin
      .from("spaces")
      .select("id")
      .eq("short_id", data.shortId)
      .maybeSingle();

    if (!space) return { ok: false as const, redemptions: 0 };

    const { data: offer } = await supabaseAdmin
      .from("space_offers")
      .select("id, active, redemptions_count")
      .eq("space_id", space.id)
      .maybeSingle();

    if (!offer || !offer.active) {
      return { ok: false as const, redemptions: offer?.redemptions_count ?? 0 };
    }

    const { data: existing } = await supabaseAdmin
      .from("offer_redemptions")
      .select("id")
      .eq("space_id", space.id)
      .eq("context_key", data.contextKey)
      .maybeSingle();

    if (existing) {
      return { ok: true as const, alreadyRedeemed: true, redemptions: offer.redemptions_count };
    }

    const { error: insertErr } = await supabaseAdmin.from("offer_redemptions").insert({
      offer_id: offer.id,
      space_id: space.id,
      context_key: data.contextKey,
      redeemed_by_device: identity.deviceId ?? null,
      redeemed_by_user: identity.userId ?? null,
    });

    if (insertErr) {
      return { ok: true as const, alreadyRedeemed: true, redemptions: offer.redemptions_count };
    }

    const nextCount = (offer.redemptions_count ?? 0) + 1;
    await supabaseAdmin
      .from("space_offers")
      .update({ redemptions_count: nextCount })
      .eq("id", offer.id);

    return { ok: true as const, alreadyRedeemed: false, redemptions: nextCount };
  });
