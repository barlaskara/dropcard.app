import { z } from "zod";

const schema = z.object({
  firstName: z.string().trim().max(40).nullable().optional(),
  age: z.number().int().min(18).max(120).nullable().optional(),
  photoUrl: safeHttpUrlSchema.nullable().optional(),
  gender: z.enum(["woman", "man", "nonbinary", "other"]).nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarMode: z.enum(["photo", "cartoon"]).optional(),
  interests: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);

  const patch: {
    id: string;
    first_name?: string | null;
    age?: number | null;
    photo_url?: string | null;
    gender?: string | null;
    bio?: string | null;
    avatar_mode?: string;
    interests?: string[];
  } = { id: auth.userId };

  if (data.firstName !== undefined) {
    patch.first_name = data.firstName && data.firstName.length > 0 ? data.firstName : null;
  }
  if (data.age !== undefined) patch.age = data.age;
  if (data.photoUrl !== undefined) patch.photo_url = data.photoUrl;
  if (data.gender !== undefined) patch.gender = data.gender;
  if (data.bio !== undefined) patch.bio = data.bio;
  if (data.avatarMode !== undefined) patch.avatar_mode = data.avatarMode;
  if (data.interests !== undefined) patch.interests = data.interests;

  const { error } = await supabaseAdmin
    .from("profiles")
    .upsert(patch, { onConflict: "id" });

  if (error) {
    console.error("[profile/update] Supabase error:", error);
    throw createError({
      statusCode: 500,
      statusMessage: error.message || "Could not save profile.",
    });
  }

  return { ok: true };
});
