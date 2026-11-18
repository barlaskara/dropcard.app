import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("profiles")
      .select("id, first_name, age, photo_url, gender, bio, cartoon_url, avatar_mode, interests")
      .eq("id", context.userId)
      .maybeSingle();
    return (
      data ?? {
        id: context.userId,
        first_name: null,
        age: null,
        photo_url: null,
        gender: null,
        bio: null,
        cartoon_url: null,
        interests: [] as string[],
        avatar_mode: "photo",
      }
    );
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      firstName: string;
      age?: number | null;
      photoUrl?: string | null;
      gender?: string | null;
      bio?: string | null;
      avatarMode?: "photo" | "cartoon";
      interests?: string[];
    }) =>
      z
        .object({
          firstName: z.string().trim().min(1).max(40),
          age: z.number().int().min(18).max(120).nullable().optional(),
          photoUrl: z.string().url().nullable().optional(),
          gender: z.enum(["woman", "man", "nonbinary", "other"]).nullable().optional(),
          bio: z.string().trim().max(300).nullable().optional(),
          avatarMode: z.enum(["photo", "cartoon"]).optional(),
          interests: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: {
      first_name: string;
      age?: number | null;
      photo_url?: string | null;
      gender?: string | null;
      bio?: string | null;
      avatar_mode?: string;
      interests?: string[];
    } = { first_name: data.firstName };
    if (data.age !== undefined) patch.age = data.age;
    if (data.photoUrl !== undefined) patch.photo_url = data.photoUrl;
    if (data.gender !== undefined) patch.gender = data.gender;
    if (data.bio !== undefined) patch.bio = data.bio;
    if (data.avatarMode !== undefined) patch.avatar_mode = data.avatarMode;
    if (data.interests !== undefined) patch.interests = data.interests;

    const { error } = await context.supabase
      .from("profiles")
      .update(patch)
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
