import { z } from "zod";
import { PoolOfferInputSchema, spaceSlug } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  name: z.string().trim().min(2).max(60),
  category: z.string().trim().max(24).optional(),
  blurb: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(5000).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  offer: PoolOfferInputSchema.nullable().optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:create", 15, 60_000);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid space data.",
  });
  const identity = await resolveIdentity(event, data.anonToken);
  const chosenSlug = data.shortId?.trim() || spaceSlug(data.name, makeShortId(4));

  if (chosenSlug.toLowerCase() === "open") {
    throw createError({ statusCode: 400, statusMessage: "That space code is reserved." });
  }

  const { data: spaceRow, error } = await supabaseAdmin
    .from("spaces")
    .insert({
      short_id: chosenSlug,
      name: data.name,
      category: data.category ?? "other",
      description:
        data.blurb?.trim() ||
        "Hosted space · scan the printed table QR or enter the space code to check in.",
      host_id: auth.userId,
      host_device_id: identity.deviceId ?? null,
      lat: data.lat ?? null,
      lng: data.lng ?? null,
      radius_m: data.radiusM ?? 300,
      active: true,
    })
    .select("id, short_id, name, category, description, active, created_at")
    .single();

  if (error || !spaceRow) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not create hosted space.",
    });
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
