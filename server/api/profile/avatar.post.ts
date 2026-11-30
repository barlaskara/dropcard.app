import { readMultipartFormData } from "h3";
import type { ProfileAvatarUploadOutput } from "@dropnote/contracts";
import { requireAuth } from "../../utils/auth";
import { supabaseAdmin } from "../../utils/supabase";
import { enforceRateLimit } from "../../utils/validate";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export default defineEventHandler(async (event): Promise<ProfileAvatarUploadOutput> => {
  enforceRateLimit(event, "profile:avatar", 10, 60_000);
  const auth = await requireAuth(event);

  const parts = await readMultipartFormData(event);
  const filePart = parts?.find((p) => p.name === "file" && p.data && p.data.length > 0);
  if (!filePart) {
    throw createError({
      statusCode: 400,
      statusMessage: "Please attach an image file.",
    });
  }

  if (filePart.data.length > MAX_AVATAR_BYTES) {
    throw createError({
      statusCode: 400,
      statusMessage: "Photo must be 5 MB or smaller.",
    });
  }

  const contentType = (filePart.type || "image/jpeg").toLowerCase();
  const ext = ALLOWED_MIME_EXT[contentType];
  if (!ext) {
    throw createError({
      statusCode: 400,
      statusMessage: "Unsupported image format. Use JPEG, PNG, or WebP.",
    });
  }

  const objectPath = `${auth.userId}/avatar-${Date.now()}.${ext}`;
  const { error: uploadErr } = await supabaseAdmin.storage
    .from("profile-photos")
    .upload(objectPath, filePart.data, {
      upsert: true,
      contentType,
      cacheControl: "3600",
    });

  if (uploadErr) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not upload profile photo.",
    });
  }

  const { data: signed, error: signErr } = await supabaseAdmin.storage
    .from("profile-photos")
    .createSignedUrl(objectPath, 60 * 60 * 24 * 365);

  if (signErr || !signed?.signedUrl) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not create photo URL.",
    });
  }

  return { remoteUrl: signed.signedUrl };
});
