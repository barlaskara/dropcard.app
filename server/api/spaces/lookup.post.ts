import { z } from "zod";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Enter a valid space code.",
  });
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  const cleanSlug = data.shortId.trim();
  if (cleanSlug.toLowerCase() === "open") {
    return { found: false as const, reason: "reserved" as const };
  }

  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select(
      "id, short_id, name, category, description, host_id, host_device_id, active, ends_at, created_at",
    )
    .ilike("short_id", cleanSlug)
    .maybeSingle();

  if (!space) {
    return { found: false as const, reason: "not_found" as const };
  }

  const expired = Boolean(space.ends_at && new Date(space.ends_at).getTime() <= Date.now());
  if (expired) {
    return { found: false as const, reason: "expired" as const };
  }

  const { data: offer } = await supabaseAdmin
    .from("space_offers")
    .select("title, discount_label, code, terms, active, redemptions_count")
    .eq("space_id", space.id)
    .maybeSingle();

  const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { count } = await supabaseAdmin
    .from("pool_checkins")
    .select("visitor_key", { count: "exact", head: true })
    .eq("space_id", space.id)
    .gte("last_seen_at", sinceIso);

  const hostedByMe =
    space.host_id === userId ||
    (space.host_id == null && identity.deviceId != null && space.host_device_id === identity.deviceId);

  return {
    found: true as const,
    pool: {
      id: space.short_id,
      dbId: space.id,
      name: space.name,
      category: (space.category || "other") as string,
      blurb: space.description || "Hosted space · checked in via QR or invite code.",
      hostedByMe,
      active: Boolean(space.active),
      createdAt: new Date(space.created_at).getTime(),
      liveVisitors: count ?? 0,
      offer:
        offer && (offer.active || hostedByMe)
          ? {
              title: offer.title,
              discountLabel: offer.discount_label,
              code: offer.code,
              terms: offer.terms,
              active: Boolean(offer.active),
              redemptions: offer.redemptions_count ?? 0,
            }
          : undefined,
    },
  };
});
