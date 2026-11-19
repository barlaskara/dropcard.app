import { z } from "zod";
import {
  AvatarConfigSchema,
  parseDevicePresence,
  serializeDevicePresence,
} from "../../utils/spaces";

const schema = z.object({
  firstName: z.string().trim().max(40).nullable().optional(),
  age: z.number().int().min(18).max(120).nullable().optional(),
  photoUrl: safeHttpUrlSchema.nullable().optional(),
  gender: z.enum(["woman", "man", "nonbinary", "other"]).nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarMode: z.enum(["photo", "cartoon"]).optional(),
  interests: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  avatarConfig: AvatarConfigSchema.nullable().optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  anonToken: safeAnonTokenSchema.optional(),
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

  const hasProfileFields = Object.keys(patch).length > 1;
  if (hasProfileFields) {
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
  }

  // Sync unified Avatar Studio settings (cartoon config, blur level, seed) to device presence
  if (
    data.avatarConfig !== undefined ||
    data.anonymity !== undefined ||
    data.avatarSeed !== undefined
  ) {
    const identity = await resolveIdentity(event, data.anonToken);
    if (identity.deviceId) {
      const { data: dev } = await supabaseAdmin
        .from("devices")
        .select("label, user_id")
        .eq("id", identity.deviceId)
        .maybeSingle();

      if (dev && (!dev.user_id || dev.user_id === auth.userId)) {
        const current = parseDevicePresence(dev.label);
        const nextMeta = {
          ...current,
          ...(data.anonymity !== undefined ? { anonymity: data.anonymity } : {}),
          ...(data.avatarSeed !== undefined ? { avatarSeed: data.avatarSeed } : {}),
          ...(data.avatarConfig !== undefined
            ? { avatarConfig: data.avatarConfig ?? undefined }
            : {}),
        };
        await supabaseAdmin
          .from("devices")
          .update({
            label: serializeDevicePresence(nextMeta),
            user_id: auth.userId,
          })
          .eq("id", identity.deviceId);
      }
    }
  }

  return { ok: true };
});
