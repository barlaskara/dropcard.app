import { getHeader, getRouterParam, sendStream, setResponseHeader, setResponseStatus } from "h3";
import { getObjectStorage } from "../../../../utils/storage";
import { enforceRateLimit } from "../../../../utils/validate";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_FILE_RE = /^avatar-\d+\.(jpg|png|webp)$/i;

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function matchesIfNoneMatch(ifNoneMatch: string | undefined, etag: string | undefined): boolean {
  if (!ifNoneMatch || !etag) return false;
  const normalizedTarget = etag.replace(/^W\//i, "").trim();
  return ifNoneMatch
    .split(",")
    .map((part) => part.trim())
    .some((candidate) => candidate === "*" || candidate.replace(/^W\//i, "") === normalizedTarget);
}

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "profile:avatar:get", 120, 60_000);
  const userId = getRouterParam(event, "userId") ?? "";
  const filename = getRouterParam(event, "filename") ?? "";

  if (!UUID_RE.test(userId) || !AVATAR_FILE_RE.test(filename)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid avatar path." });
  }

  const objectKey = `${userId}/${filename}`;
  const storage = getObjectStorage();
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const ifNoneMatch = getHeader(event, "if-none-match");

  if (typeof storage.getObjectStream === "function") {
    const stored = await storage.getObjectStream(objectKey);
    if (!stored) {
      throw createError({ statusCode: 404, statusMessage: "Avatar not found." });
    }

    const contentType = EXT_MIME[ext] ?? stored.contentType;
    setResponseHeader(event, "Content-Type", contentType);
    setResponseHeader(event, "Cache-Control", "public, max-age=31536000, immutable");
    setResponseHeader(event, "X-Content-Type-Options", "nosniff");
    if (stored.etag) {
      setResponseHeader(event, "ETag", stored.etag);
    }
    if (stored.contentLength !== undefined) {
      setResponseHeader(event, "Content-Length", stored.contentLength);
    }

    if (matchesIfNoneMatch(ifNoneMatch, stored.etag)) {
      void stored.stream.cancel().catch(() => {});
      setResponseStatus(event, 304);
      return null;
    }

    return sendStream(event, stored.stream);
  }

  const stored = await storage.getObject(objectKey);
  if (!stored) {
    throw createError({ statusCode: 404, statusMessage: "Avatar not found." });
  }

  const contentType = EXT_MIME[ext] ?? stored.contentType;
  setResponseHeader(event, "Content-Type", contentType);
  setResponseHeader(event, "Cache-Control", "public, max-age=31536000, immutable");
  setResponseHeader(event, "X-Content-Type-Options", "nosniff");
  if (stored.etag) {
    setResponseHeader(event, "ETag", stored.etag);
  }

  if (matchesIfNoneMatch(ifNoneMatch, stored.etag)) {
    setResponseStatus(event, 304);
    return null;
  }

  return stored.body;
});
