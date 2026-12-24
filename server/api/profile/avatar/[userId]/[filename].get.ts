import { getRouterParam, setResponseHeader } from "h3";
import { getObjectStorage } from "../../../../utils/storage";
import { enforceRateLimit } from "../../../../utils/validate";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_FILE_RE = /^avatar-\d+\.(jpg|png|webp)$/i;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "profile:avatar:get", 120, 60_000);
  const userId = getRouterParam(event, "userId") ?? "";
  const filename = getRouterParam(event, "filename") ?? "";

  if (!UUID_RE.test(userId) || !AVATAR_FILE_RE.test(filename)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid avatar path." });
  }

  const stored = await getObjectStorage().getObject(`${userId}/${filename}`);
  if (!stored) {
    throw createError({ statusCode: 404, statusMessage: "Avatar not found." });
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = EXT_MIME[ext] ?? stored.contentType;

  setResponseHeader(event, "Content-Type", contentType);
  setResponseHeader(event, "Cache-Control", "public, max-age=31536000, immutable");
  setResponseHeader(event, "X-Content-Type-Options", "nosniff");
  if (stored.etag) {
    setResponseHeader(event, "ETag", stored.etag);
  }

  return stored.body;
});
