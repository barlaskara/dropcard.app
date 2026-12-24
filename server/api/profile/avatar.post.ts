import { readMultipartFormData } from "h3";
import type { ProfileAvatarUploadOutput } from "@dropnote/contracts";
import { requireAuth } from "../../utils/auth";
import {
  detectImageMimeFromBytes,
  getObjectStorage,
  hasConfiguredObjectStorage,
  type SupportedAvatarMime,
} from "../../utils/storage";
import { enforceRateLimit } from "../../utils/validate";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<SupportedAvatarMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export default defineEventHandler(async (event): Promise<ProfileAvatarUploadOutput> => {
  await enforceRateLimit(event, "profile:avatar", 10, 60_000);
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

  const detectedMime = detectImageMimeFromBytes(filePart.data);
  if (!detectedMime) {
    throw createError({
      statusCode: 400,
      statusMessage: "Unsupported or corrupted image file. Use JPEG, PNG, or WebP.",
    });
  }
  const declaredMime = (filePart.type || "").toLowerCase().trim();
  if (declaredMime && declaredMime !== detectedMime) {
    throw createError({
      statusCode: 400,
      statusMessage: "Image format does not match its declared content type.",
    });
  }
  const contentType = detectedMime;
  const ext = ALLOWED_MIME_EXT[detectedMime];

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
