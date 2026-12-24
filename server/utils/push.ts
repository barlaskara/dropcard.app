import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { decodedBase64UrlLength } from "@dropnote/contracts";
import { getDbPool } from "./db";
import { isSafeIdentifierValue } from "./server-utils";

type VapidKeys = { publicKey: string; privateKey: string; subject: string };

let cachedKeys: VapidKeys | null = null;
const RUNTIME_VAPID_FILE = path.join(os.tmpdir(), "dropnote-vapid-keys.json");
const LEGACY_VAPID_FILE = path.join(os.tmpdir(), "matchbox-vapid-keys.json");
const MAX_PUSH_PAYLOAD_BYTES = 3500;
const PUSH_TIMEOUT_MS = 5_000;
const PUSH_RETRY_DELAY_MS = 300;
const STRICT_BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const STALE_TOKEN_ERROR_RE =
  /unregistered|NotRegistered|InvalidRegistration|BadDeviceToken|DeviceTokenNotForTopic|VapidPkHashMismatch|MismatchSenderId/i;
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ECONNREFUSED",
  "EPIPE",
  "ERR_SOCKET_CLOSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ESOCKETTIMEDOUT",
]);
const RETRYABLE_NETWORK_MESSAGE_RE =
  /socket timeout|socket hang up|econnreset|etimedout|tls/i;

// Disable socket keep-alive so frozen serverless containers do not reuse stale FCM/APNs sockets.
const PUSH_HTTPS_AGENT = new https.Agent({ keepAlive: false });

export class VapidConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VapidConfigError";
  }
}

export function resetVapidConfigCache(): void {
  cachedKeys = null;
}

async function loadWebPush(): Promise<typeof import("web-push")> {
  const mod = await import("web-push");
  return (mod as unknown as { default?: typeof import("web-push") }).default ?? mod;
}

export function deriveVapidPublicKey(privateKey: string): string {
  const priv = privateKey.trim();
  if (!STRICT_BASE64URL_RE.test(priv) || decodedBase64UrlLength(priv) !== 32) {
    throw new VapidConfigError(
      "VAPID_PRIVATE_KEY must be a valid 32-byte base64url string.",
    );
  }
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(priv, "base64url"));
  let pubBuf = ecdh.getPublicKey();
  if (pubBuf.length < 65) {
    pubBuf = Buffer.concat([Buffer.alloc(65 - pubBuf.length), pubBuf]);
  }
  return pubBuf.toString("base64url");
}

function isLocalhostVapidHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "[::1]" || lower === "::1";
}
// Filter out localhost mailto: and https:// URLs in production
function isValidVapidSubject(subject: string, isProd = false): boolean {
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) return false;
  try {
    const parsed = new URL(subject);
    if (isProd && parsed.protocol === "https:" && isLocalhostVapidHost(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function validateVapidKeys(
  pub: string,
  priv: string,
  subject: string,
  isProd = false,
): VapidKeys {
  if (!isValidVapidSubject(subject, isProd)) {
    throw new VapidConfigError(
      isProd
        ? "VAPID_SUBJECT must be a non-localhost mailto: or https:// URL in production."
        : "VAPID_SUBJECT must be a valid mailto: or https:// URL.",
    );
  }
  if (
    !STRICT_BASE64URL_RE.test(pub) ||
    !STRICT_BASE64URL_RE.test(priv) ||
    decodedBase64UrlLength(pub) !== 65 ||
    decodedBase64UrlLength(priv) !== 32
  ) {
    throw new VapidConfigError(
      "VAPID keys must be valid uncompressed P-256 base64url strings.",
    );
  }
  if (deriveVapidPublicKey(priv) !== pub) {
    throw new VapidConfigError("VAPID_PUBLIC_KEY does not match VAPID_PRIVATE_KEY.");
  }
  return { publicKey: pub, privateKey: priv, subject };
}

function sanitizeWebPushTopic(tag?: string): string | undefined {
  if (!tag) return undefined;
  const trimmed = tag.trim();
  if (!trimmed) return undefined;
  if (/^chat-[0-9a-f-]{36}$/i.test(trimmed)) {
    return `chat-${trimmed.slice(5).replace(/-/g, "").slice(0, 27)}`;
  }
  const clean = trimmed.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 32);
  return clean || undefined;
}

function buildPushPayloadJson(payload: PushPayload): string {
  const title = payload.title.trim().slice(0, 100) || "DropNote";
  const url = payload.url?.startsWith("/") ? payload.url : "/chats";
  const tag = payload.tag?.trim().slice(0, 64) || "dropnote-chat";
  let body = payload.body.slice(0, 240);

  let json = JSON.stringify({ title, body, url, tag });
  while (Buffer.byteLength(json, "utf8") > MAX_PUSH_PAYLOAD_BYTES && body.length > 0) {
    body = body.slice(0, Math.max(0, Math.floor(body.length * 0.75) - 1));
    json = JSON.stringify({ title, body: body ? `${body}…` : "", url, tag });
  }
  if (Buffer.byteLength(json, "utf8") > MAX_PUSH_PAYLOAD_BYTES) {
    return JSON.stringify({ title: title.slice(0, 64), body: "", url, tag: "dropnote-chat" });
  }
  return json;
}

function safeEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "unknown";
  }
}

export async function getVapidConfig(): Promise<VapidKeys> {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:push@dropnote.ch";
  const isProd = process.env.NODE_ENV === "production";

  if (envPub && envPriv) {
    cachedKeys = validateVapidKeys(envPub, envPriv, subject, isProd);
    return cachedKeys;
  }

  if (envPriv && !envPub) {
    const derivedPub = deriveVapidPublicKey(envPriv);
    cachedKeys = validateVapidKeys(derivedPub, envPriv, subject, isProd);
    console.warn(
      "[push] VAPID_PUBLIC_KEY not set; derived matching public key from VAPID_PRIVATE_KEY.",
    );
    return cachedKeys;
  }

  if (envPub && !envPriv) {
    throw new VapidConfigError(
      "VAPID_PRIVATE_KEY must be configured when VAPID_PUBLIC_KEY is set.",
    );
  }

  if (isProd) {
    throw new VapidConfigError(
      "VAPID_PRIVATE_KEY (and VAPID_PUBLIC_KEY) must be set in production.",
    );
  }

  try {
    const fileToRead = fs.existsSync(RUNTIME_VAPID_FILE)
      ? RUNTIME_VAPID_FILE
      : fs.existsSync(LEGACY_VAPID_FILE)
        ? LEGACY_VAPID_FILE
        : null;
    if (fileToRead) {
      const parsed = JSON.parse(fs.readFileSync(fileToRead, "utf8")) as Partial<VapidKeys>;
      if (parsed.publicKey && parsed.privateKey) {
        cachedKeys = validateVapidKeys(parsed.publicKey, parsed.privateKey, subject);
        return cachedKeys;
      }
    }
  } catch {
    // regenerate below if unreadable or invalid
  }

  const webpush = await loadWebPush();
  const generated = webpush.generateVAPIDKeys();
  cachedKeys = validateVapidKeys(generated.publicKey, generated.privateKey, subject);
  try {
    fs.writeFileSync(RUNTIME_VAPID_FILE, JSON.stringify(cachedKeys), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal if /tmp isn't writable
  }
  return cachedKeys;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

function extractNetworkErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const direct = (err as { code?: unknown }).code;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const cause = (err as { cause?: unknown }).cause;
  if (typeof cause === "object" && cause !== null) {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === "string" && nested.trim()) return nested.trim();
  }
  return undefined;
}

export function isStalePushSubscriptionError(
  status: number,
  body: string,
  message: string,
): boolean {
  return (
    status === 404 ||
    status === 410 ||
    ((status === 400 || status === 403) && STALE_TOKEN_ERROR_RE.test(`${body} ${message}`))
  );
}

export function isRetryablePushNetworkError(err: unknown): boolean {
  const status =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: number }).statusCode)
      : 0;
  if (status > 0) return false;

  const code = extractNetworkErrorCode(err);
  if (code && RETRYABLE_NETWORK_CODES.has(code)) return true;

  const message = err instanceof Error ? err.message : "";
  return RETRYABLE_NETWORK_MESSAGE_RE.test(message);
}

function formatPushFailureReason(err: unknown): { code: string; reason: string } {
  const code = extractNetworkErrorCode(err) ?? "none";
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const sanitized = rawMessage.replace(/https?:\/\/\S+/gi, "[url]").trim().slice(0, 120);
  return { code, reason: sanitized || "unknown" };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function notifyDevicesPush({
  deviceIds,
  userIds,
  payload,
}: {
  deviceIds?: (string | null | undefined)[];
  userIds?: (string | null | undefined)[];
  payload: PushPayload;
}) {
  const cleanDevices = Array.from(
    new Set((deviceIds ?? []).filter((x): x is string => isSafeIdentifierValue(x))),
  );
  const cleanUsers = Array.from(
    new Set((userIds ?? []).filter((x): x is string => isSafeIdentifierValue(x))),
  );
  if (cleanDevices.length === 0 && cleanUsers.length === 0) return { sent: 0 };

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (cleanDevices.length > 0) {
    params.push(cleanDevices);
    clauses.push(`device_id = ANY($${params.length}::uuid[])`);
  }
  if (cleanUsers.length > 0) {
    params.push(cleanUsers);
    clauses.push(`user_id = ANY($${params.length}::uuid[])`);
  }

  const res = await getDbPool().query(
    `SELECT id, endpoint, p256dh, auth
     FROM public.push_subscriptions
     WHERE ${clauses.join(" OR ")}`,
    params,
  );

  const rows = res.rows as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;
  if (rows.length === 0) return { sent: 0 };

  const webpush = await loadWebPush();
  const keys = await getVapidConfig();
  const jsonPayload = buildPushPayloadJson(payload);
  const topic = sanitizeWebPushTopic(payload.tag);
  const requestOptions = {
    TTL: 86_400,
    urgency: "high" as const,
    timeout: PUSH_TIMEOUT_MS,
    agent: PUSH_HTTPS_AGENT,
    vapidDetails: keys,
    ...(topic ? { topic } : {}),
  };

  const staleIds: string[] = [];
  let sent = 0;

  await Promise.allSettled(
    rows.map(async (sub) => {
      const subscription = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };
      try {
        try {
          await webpush.sendNotification(subscription, jsonPayload, requestOptions);
        } catch (firstErr: unknown) {
          if (!isRetryablePushNetworkError(firstErr)) throw firstErr;
          await sleepMs(PUSH_RETRY_DELAY_MS);
          await webpush.sendNotification(subscription, jsonPayload, requestOptions);
        }
        sent++;
      } catch (err: unknown) {
        const status =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const body =
          typeof err === "object" && err !== null && "body" in err
            ? String((err as { body?: unknown }).body ?? "")
            : "";
        const message = err instanceof Error ? err.message : "";
        const shouldPrune = isStalePushSubscriptionError(status, body, message);

        if (shouldPrune) {
          staleIds.push(sub.id);
        } else {
          const { code, reason } = formatPushFailureReason(err);
          console.warn(
            `[push] delivery failed host=${safeEndpointHost(sub.endpoint)} status=${status || "network"} code=${code} reason=${JSON.stringify(reason)}`,
          );
        }
      }
    }),
  );

  if (staleIds.length > 0) {
    await getDbPool().query(
      `DELETE FROM public.push_subscriptions WHERE id = ANY($1::uuid[])`,
      [staleIds],
    );
  }

  return { sent };
}
