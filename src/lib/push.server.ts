import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

type VapidKeys = { publicKey: string; privateKey: string; subject: string };

let cachedKeys: VapidKeys | null = null;
const RUNTIME_VAPID_FILE = path.join(os.tmpdir(), "matchbox-vapid-keys.json");

export async function getVapidConfig(): Promise<VapidKeys> {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:push@matchbox.app";

  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv, subject };
    return cachedKeys;
  }

  try {
    if (fs.existsSync(RUNTIME_VAPID_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RUNTIME_VAPID_FILE, "utf8")) as Partial<VapidKeys>;
      if (parsed.publicKey && parsed.privateKey) {
        cachedKeys = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject,
        };
        return cachedKeys;
      }
    }
  } catch {
    // regenerate below if unreadable
  }

  const webpush = (await import("web-push")).default;
  const generated = webpush.generateVAPIDKeys();
  cachedKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey, subject };
  try {
    fs.writeFileSync(RUNTIME_VAPID_FILE, JSON.stringify(cachedKeys), "utf8");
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

/**
 * Dispatches encrypted Web Push notifications to all registered devices/users
 * for a recipient and prunes expired (404 / 410) push endpoints automatically.
 */
export async function notifyDevicesPush({
  deviceIds,
  userIds,
  payload,
}: {
  deviceIds?: (string | null | undefined)[];
  userIds?: (string | null | undefined)[];
  payload: PushPayload;
}) {
  const cleanDevices = Array.from(new Set((deviceIds ?? []).filter((x): x is string => Boolean(x))));
  const cleanUsers = Array.from(new Set((userIds ?? []).filter((x): x is string => Boolean(x))));
  if (cleanDevices.length === 0 && cleanUsers.length === 0) return { sent: 0 };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);

  const jsonPayload = JSON.stringify({
    title: payload.title,
    body: payload.body.slice(0, 180),
    url: payload.url ?? "/chats",
    tag: payload.tag ?? "matchbox-chat",
  });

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
          { TTL: 3600 },
        );
        sent++;
      } catch (err: unknown) {
        const status =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (status === 404 || status === 410) {
          staleIds.push(sub.id);
        }
      }
    }),
  );

  if (staleIds.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", staleIds);
  }

  return { sent };
}
