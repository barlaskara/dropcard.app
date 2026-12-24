import { createHash, createHmac } from "node:crypto";
import process from "node:process";
import {
  createPgPool,
  describeSafeUrl,
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
  loadDotEnv,
} from "./db-env.mjs";

loadDotEnv();

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const clearBroken = args.has("--clear-broken");

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const AVATAR_FILE_RE = /^avatar-\d+\.(jpg|png|webp)$/i;
const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function pickEnv(...keys) {
  for (const key of keys) {
    const val = (process.env[key] || "").trim();
    if (val) return val;
  }
  return undefined;
}

function resolveS3Config() {
  const endpoint = pickEnv("ENDPOINT_URL_S3", "AWS_ENDPOINT_URL_S3", "S3_ENDPOINT");
  const accessKeyId = pickEnv("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID");
  const secretAccessKey = pickEnv("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY");
  const region = pickEnv("S3_REGION", "AWS_REGION") ?? "eu-central-1";
  const bucket = pickEnv("S3_BUCKET", "AWS_S3_BUCKET") ?? "profile-photos";
  const forcePathStyle = pickEnv("S3_FORCE_PATH_STYLE")?.toLowerCase() !== "false";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return {
    endpointUrl: new URL(endpoint.replace(/\/+$/, "")),
    accessKeyId,
    secretAccessKey,
    region,
    bucket,
    forcePathStyle,
    timeoutMs: 15_000,
  };
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeObjectKey(key) {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeRfc3986(segment))
    .join("/");
}

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key, data) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function formatAmzDate(date) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function buildTarget(cfg, objectKey) {
  const basePath = cfg.endpointUrl.pathname.replace(/\/+$/, "");
  const encodedKey = objectKey ? encodeObjectKey(objectKey) : "";

  if (cfg.forcePathStyle) {
    const encodedBucket = encodeRfc3986(cfg.bucket);
    const canonicalUri = encodedKey
      ? `${basePath}/${encodedBucket}/${encodedKey}`
      : `${basePath}/${encodedBucket}`;
    const url = new URL(cfg.endpointUrl.origin);
    url.pathname = canonicalUri;
    return { url, canonicalUri, host: cfg.endpointUrl.host };
  }

  const host = `${cfg.bucket}.${cfg.endpointUrl.host}`;
  const canonicalUri = encodedKey ? `${basePath}/${encodedKey}` : `${basePath || "/"}`;
  const url = new URL(`${cfg.endpointUrl.protocol}//${host}`);
  url.pathname = canonicalUri;
  return { url, canonicalUri, host };
}

function signRequest(cfg, { method, canonicalUri, host, extraHeaders = {}, body }) {
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash = body && body.byteLength > 0 ? sha256Hex(body) : EMPTY_SHA256;

  const canonicalHeadersMap = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const requestHeaders = {
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  for (const [rawKey, rawVal] of Object.entries(extraHeaders)) {
    if (!rawVal) continue;
    const lowerKey = rawKey.toLowerCase();
    const trimmedVal = String(rawVal).trim().replace(/\s+/g, " ");
    canonicalHeadersMap[lowerKey] = trimmedVal;
    requestHeaders[lowerKey] = trimmedVal;
  }

  const sortedHeaderNames = Object.keys(canonicalHeadersMap).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((name) => `${name}:${canonicalHeadersMap[name]}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  requestHeaders.authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return requestHeaders;
}

function isNoSuchBucket(status, bodyText) {
  return status === 404 && /NoSuchBucket/i.test(bodyText);
}

function isBucketAlreadyExists(status, bodyText) {
  return status === 409 || /BucketAlreadyOwnedByYou|BucketAlreadyExists/i.test(bodyText);
}

async function createBucket(cfg) {
  const { url, canonicalUri, host } = buildTarget(cfg);
  const headers = signRequest(cfg, { method: "PUT", canonicalUri, host });
  const res = await fetch(url.toString(), {
    method: "PUT",
    headers,
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
  if (res.ok) return;
  const text = await res.text().catch(() => "");
  if (isBucketAlreadyExists(res.status, text)) return;
  throw new Error(`S3 createBucket failed (${res.status}): ${text.slice(0, 300)}`);
}

async function sendPutObject(cfg, key, body, contentType, cacheControl) {
  const { url, canonicalUri, host } = buildTarget(cfg, key);
  const headers = signRequest(cfg, {
    method: "PUT",
    canonicalUri,
    host,
    extraHeaders: {
      "content-type": contentType,
      "cache-control": cacheControl,
    },
    body,
  });
  return fetch(url.toString(), {
    method: "PUT",
    headers,
    body,
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
}

async function putObject(cfg, key, body, contentType) {
  const cacheControl = "public, max-age=31536000, immutable";
  let res = await sendPutObject(cfg, key, body, contentType, cacheControl);
  if (res.ok) return;
  const firstError = await res.text().catch(() => "");
  if (isNoSuchBucket(res.status, firstError)) {
    await createBucket(cfg);
    res = await sendPutObject(cfg, key, body, contentType, cacheControl);
    if (res.ok) return;
    const retryError = await res.text().catch(() => "");
    throw new Error(`S3 putObject failed after bucket creation (${res.status}): ${retryError.slice(0, 300)}`);
  }
  throw new Error(`S3 putObject failed (${res.status}): ${firstError.slice(0, 300)}`);
}

async function getObjectByteLength(cfg, key) {
  const { url, canonicalUri, host } = buildTarget(cfg, key);
  const headers = signRequest(cfg, { method: "GET", canonicalUri, host });
  const res = await fetch(url.toString(), {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`S3 read-back failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength;
}

function deriveFilename(rawUrl, ext) {
  try {
    const u = new URL(rawUrl);
    const basename = u.pathname.split("/").filter(Boolean).pop() ?? "";
    if (AVATAR_FILE_RE.test(basename)) {
      return basename;
    }
  } catch {
    // fall through
  }
  return `avatar-${Date.now()}.${ext}`;
}

async function downloadLegacyImage(rawUrl) {
  const res = await fetch(rawUrl, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    return { ok: false, reason: `HTTP ${res.status} ${res.statusText || ""}`.trim() };
  }
  const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_MIME_EXT[contentType];
  if (!ext) {
    return { ok: false, reason: `unsupported Content-Type "${contentType || "(missing)"}"` };
  }
  const body = new Uint8Array(await res.arrayBuffer());
  if (body.byteLength === 0) {
    return { ok: false, reason: "empty response body" };
  }
  if (body.byteLength > MAX_AVATAR_BYTES) {
    return { ok: false, reason: `image exceeds 5 MB (${body.byteLength} bytes)` };
  }
  return { ok: true, contentType, ext, body };
}

const dbUrl = getRuntimeDatabaseUrl() || getMigrationDatabaseUrl();
if (!dbUrl) {
  console.error("ERROR: Neither DATABASE_URL nor MIGRATION_DATABASE_URL is configured.");
  process.exit(1);
}

const s3Cfg = resolveS3Config();
if (!s3Cfg && !dryRun && !clearBroken) {
  console.error(
    "ERROR: S3 object storage is not configured (set ENDPOINT_URL_S3/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY or AWS_* equivalents).",
  );
  process.exit(1);
}

console.log(`Target DB: ${describeSafeUrl(dbUrl)}`);
console.log(
  s3Cfg
    ? `Target S3: bucket="${s3Cfg.bucket}" region="${s3Cfg.region}" host="${s3Cfg.endpointUrl.host}"`
    : "Target S3: (not configured)",
);
if (dryRun) console.log("Mode: --dry-run (no uploads or DB updates)");
if (clearBroken) console.log("Mode: --clear-broken (unreachable legacy URLs will be cleared)");

const pool = createPgPool(dbUrl);
let hadFailures = false;

try {
  const client = await pool.connect();
  try {
    const profileRes = await client.query(
      `SELECT id, photo_url, avatar_mode FROM public.profiles WHERE photo_url ILIKE '%supabase%'`,
    );
    const userRes = await client.query(
      `SELECT id, image FROM public.users WHERE image ILIKE '%supabase%'`,
    );

    const total = profileRes.rows.length + userRes.rows.length;
    console.log(
      `Found ${total} legacy Supabase avatar reference(s) (profiles=${profileRes.rows.length}, users=${userRes.rows.length}).`,
    );

    if (total === 0) {
      console.log("Nothing to migrate.");
    }

    for (const row of profileRes.rows) {
      console.log(`\n[profiles] id=${row.id}`);
      let downloaded;
      try {
        downloaded = await downloadLegacyImage(row.photo_url);
      } catch (err) {
        downloaded = { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }

      if (!downloaded.ok) {
        console.warn(`  UNREACHABLE/INVALID legacy URL: ${downloaded.reason}`);
        if (clearBroken && !dryRun) {
          await client.query(
            `UPDATE public.profiles SET photo_url = NULL, avatar_mode = 'cartoon' WHERE id = $1::uuid`,
            [row.id],
          );
          console.log(`  CLEARED photo_url and reset avatar_mode='cartoon'`);
        } else if (!clearBroken) {
          hadFailures = true;
          console.error(`  Pass --clear-broken to clear this unreachable legacy URL and reset avatar_mode='cartoon'.`);
        }
        continue;
      }

      const filename = deriveFilename(row.photo_url, downloaded.ext);
      const objectKey = `${row.id}/${filename}`;
      const newUrl = `/api/profile/avatar/${row.id}/${filename}`;
      console.log(`  Downloaded ${downloaded.body.byteLength} bytes (${downloaded.contentType}) -> ${objectKey}`);

      if (dryRun) {
        console.log(`  [dry-run] Would upload to S3 and update photo_url = ${newUrl}`);
        continue;
      }
      if (!s3Cfg) {
        throw new Error("S3 configuration is required to upload downloaded avatars.");
      }

      await putObject(s3Cfg, objectKey, downloaded.body, downloaded.contentType);
      const readBackBytes = await getObjectByteLength(s3Cfg, objectKey);
      if (readBackBytes !== downloaded.body.byteLength) {
        throw new Error(
          `S3 read-back size mismatch for ${objectKey}: uploaded ${downloaded.body.byteLength}, read back ${readBackBytes}`,
        );
      }
      await client.query(
        `UPDATE public.profiles SET photo_url = $1 WHERE id = $2::uuid`,
        [newUrl, row.id],
      );
      console.log(`  MIGRATED & VERIFIED (${readBackBytes} bytes) -> ${newUrl}`);
    }

    for (const row of userRes.rows) {
      console.log(`\n[users] id=${row.id}`);
      let downloaded;
      try {
        downloaded = await downloadLegacyImage(row.image);
      } catch (err) {
        downloaded = { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }

      if (!downloaded.ok) {
        console.warn(`  UNREACHABLE/INVALID legacy URL: ${downloaded.reason}`);
        if (clearBroken && !dryRun) {
          await client.query(
            `UPDATE public.users SET image = NULL WHERE id = $1::uuid`,
            [row.id],
          );
          console.log(`  CLEARED users.image`);
        } else if (!clearBroken) {
          hadFailures = true;
          console.error(`  Pass --clear-broken to clear this unreachable legacy URL.`);
        }
        continue;
      }

      const filename = deriveFilename(row.image, downloaded.ext);
      const objectKey = `${row.id}/${filename}`;
      const newUrl = `/api/profile/avatar/${row.id}/${filename}`;
      console.log(`  Downloaded ${downloaded.body.byteLength} bytes (${downloaded.contentType}) -> ${objectKey}`);

      if (dryRun) {
        console.log(`  [dry-run] Would upload to S3 and update users.image = ${newUrl}`);
        continue;
      }
      if (!s3Cfg) {
        throw new Error("S3 configuration is required to upload downloaded avatars.");
      }

      await putObject(s3Cfg, objectKey, downloaded.body, downloaded.contentType);
      const readBackBytes = await getObjectByteLength(s3Cfg, objectKey);
      if (readBackBytes !== downloaded.body.byteLength) {
        throw new Error(
          `S3 read-back size mismatch for ${objectKey}: uploaded ${downloaded.body.byteLength}, read back ${readBackBytes}`,
        );
      }
      await client.query(
        `UPDATE public.users SET image = $1 WHERE id = $2::uuid`,
        [newUrl, row.id],
      );
      console.log(`  MIGRATED & VERIFIED (${readBackBytes} bytes) -> ${newUrl}`);
    }
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}

if (hadFailures) {
  process.exit(1);
}
console.log("\nAvatar migration completed cleanly.");
