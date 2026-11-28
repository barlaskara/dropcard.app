import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { decodedBase64UrlLength } from "@dropnote/contracts";
import { supabaseAdmin } from "./supabase";

type VapidKeys = { publicKey: string; privateKey: string; subject: string };

let cachedKeys: VapidKeys | null = null;
const RUNTIME_VAPID_FILE = path.join(os.tmpdir(), "dropnote-vapid-keys.json");
const LEGACY_VAPID_FILE = path.join(os.tmpdir(), "matchbox-vapid-keys.json");
const MAX_PUSH_PAYLOAD_BYTES = 3500;
const STRICT_BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const STALE_TOKEN_ERROR_RE =
  /unregistered|NotRegistered|InvalidRegistration|DeviceTokenNotForTopic|VapidPkHashMismatch|MismatchSenderId/i;

function isValidVapidSubject(subject: string): boolean {
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) return false;
  try {
    new URL(subject);
    return true;
  } catch {
    return false;
  }
}

function validateVapidKeys(pub: string, priv: string, subject: string): VapidKeys {
  if (!isValidVapidSubject(subject)) {
    throw new Error("VAPID_SUBJECT must be a valid mailto: or https:// URL.");
  }
  if (
    !STRICT_BASE64URL_RE.test(pub) ||
    !STRICT_BASE64URL_RE.test(priv) ||
    decodedBase64UrlLength(pub) !== 65 ||
    decodedBase64UrlLength(priv) !== 32
  ) {
    throw new Error("VAPID keys must be valid uncompressed P-256 base64url strings.");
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

  if (envPub || envPriv) {
    if (!envPub || !envPriv) {
      throw new Error("Both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured together.");
    }
    cachedKeys = validateVapidKeys(envPub, envPriv, subject);
    return cachedKeys;
  }

  if (isProd) {
    throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set in production.");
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

  const webpush = (await import("web-push")).default;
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
    new Set((deviceIds ?? []).filter((x): x is string => isSafePostgrestValue(x))),
  );
  const cleanUsers = Array.from(
    new Set((userIds ?? []).filter((x): x is string => isSafePostgrestValue(x))),
  );
  if (cleanDevices.length === 0 && cleanUsers.length === 0) return { sent: 0 };

  const orClauses = [
    ...cleanDevices.map((d) => `device_id.eq.${d}`),
    ...cleanUsers.map((u) => `user_id.eq.${u}`),
  ];

  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .or(orClauses.join(","));

  const rows = subs ?? [];
  if (rows.length === 0) return { sent: 0 };

  const webpush = (await import("web-push")).default;
  const keys = await getVapidConfig();
  const jsonPayload = buildPushPayloadJson(payload);
  const topic = sanitizeWebPushTopic(payload.tag);

  const staleIds: string[] = [];
  let sent = 0;

  await Promise.allSettled(
    rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          jsonPayload,
          {
            TTL: 86_400,
            urgency: "high",
            timeout: 4_000,
            vapidDetails: keys,
            ...(topic ? { topic } : {}),
          },
        );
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
        const shouldPrune =
          status === 404 ||
          status === 410 ||
          ((status === 400 || status === 403) && STALE_TOKEN_ERROR_RE.test(`${body} ${message}`));

        if (shouldPrune) {
          staleIds.push(sub.id);
        } else {
          console.warn(
            `[push] delivery failed host=${safeEndpointHost(sub.endpoint)} status=${status || "network"}`,
          );
        }
      }
    }),
  );

  if (staleIds.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", staleIds);
  }

  return { sent };
}
