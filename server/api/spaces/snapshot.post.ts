import { z } from "zod";

const schema = z.object({ anonToken: safeAnonTokenSchema.optional() });

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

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
        s.short_id !== "open" &&
        (s.host_id === userId ||
          (s.host_id == null && identity.deviceId != null && s.host_device_id === identity.deviceId));
      const notExpired = !s.ends_at || new Date(s.ends_at).getTime() > Date.now();
      return isHost || (s.active && notExpired);
    })
    .map((s) => {
      const offer = offersBySpace.get(s.id);
      const hostedByMe =
        s.short_id !== "open" &&
        (s.host_id === userId ||
          (s.host_id == null && identity.deviceId != null && s.host_device_id === identity.deviceId));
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
      };
    });

  return { pools };
});
