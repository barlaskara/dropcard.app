import { readMultipartFormData } from "h3";
import type { ProfileAvatarUploadOutput } from "@dropnote/contracts";
import { requireAuth } from "../../utils/auth";
import { getObjectStorage, hasConfiguredObjectStorage } from "../../utils/storage";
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

  if (!hasConfiguredObjectStorage()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Photo storage is temporarily unavailable.",
    });
  }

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

  const filename = `avatar-${Date.now()}.${ext}`;
  const objectKey = `${auth.userId}/${filename}`;
  try {
    await getObjectStorage().putObject({
      key: objectKey,
      body: filePart.data,
      contentType,
      cacheControl: "public, max-age=31536000, immutable",
    });
  } catch (err) {
    console.error("[profile:avatar] upload failed", err);
    throw createError({
      statusCode: 500,
      statusMessage: "Could not upload profile photo.",
    });
  }

  return { remoteUrl: `/api/profile/avatar/${auth.userId}/${filename}` };
});
