import { z } from "zod";
import { PoolOfferInputSchema, findOwnedSpaceOrNull } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  offer: PoolOfferInputSchema.nullable(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    auth.userId,
    data.anonToken,
    "Only the host of this pool can edit its coupon.",
  );
  if (!owned) return { ok: true, persisted: false };
  const { space } = owned;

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
