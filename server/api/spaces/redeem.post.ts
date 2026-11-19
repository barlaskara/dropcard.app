import { z } from "zod";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  contextKey: z.string().trim().min(1).max(80),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await resolveIdentity(event, data.anonToken);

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
    redeemed_by_user: auth.userId,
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
