import type { H3Event } from "h3";
import { z } from "zod";
import { supabaseAdmin } from "./supabase";
import { resolveIdentity } from "./identity";
import { isSpaceHost } from "./server-utils";

export const PoolOfferInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  discountLabel: z.string().trim().min(1).max(24),
  code: z.string().trim().min(2).max(24),
  terms: z.string().trim().min(1).max(160),
  active: z.boolean().default(true),
});

export interface DevicePresenceMeta {
  mb_p: 1;
  caption?: string;
  anonymity?: number;
  avatarSeed?: string;
  displayHint?: string;
  hiTo?: string[];
}

export function parseDevicePresence(raw: string | null | undefined): DevicePresenceMeta {
  if (!raw) return { mb_p: 1 };
  try {
    const parsed = JSON.parse(raw) as Partial<DevicePresenceMeta>;
    if (parsed && typeof parsed === "object" && parsed.mb_p === 1) {
      return {
        mb_p: 1,
        caption: typeof parsed.caption === "string" ? parsed.caption.slice(0, 60) : undefined,
        anonymity:
          typeof parsed.anonymity === "number"
            ? Math.max(0, Math.min(1, parsed.anonymity))
            : undefined,
        avatarSeed: typeof parsed.avatarSeed === "string" ? parsed.avatarSeed : undefined,
        displayHint: typeof parsed.displayHint === "string" ? parsed.displayHint : undefined,
        hiTo: Array.isArray(parsed.hiTo)
          ? parsed.hiTo.filter((x): x is string => typeof x === "string").slice(-50)
          : [],
      };
    }
  } catch {
    // Plain device label string
  }
  return { mb_p: 1 };
}

export function serializeDevicePresence(meta: DevicePresenceMeta): string {
  return JSON.stringify({
    mb_p: 1,
    ...(meta.caption !== undefined ? { caption: meta.caption.slice(0, 60) } : {}),
    ...(meta.anonymity !== undefined ? { anonymity: meta.anonymity } : {}),
    ...(meta.avatarSeed ? { avatarSeed: meta.avatarSeed.slice(0, 64) } : {}),
    ...(meta.displayHint ? { displayHint: meta.displayHint.slice(0, 32) } : {}),
    ...(meta.hiTo && meta.hiTo.length > 0 ? { hiTo: meta.hiTo.slice(-50) } : {}),
  });
}

export function spaceSlug(name: string, randomSuffix: string) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return `${base || "space"}-${randomSuffix}`;
}

export async function ensureOpenSpaceRow() {
  const { data: existing } = await supabaseAdmin
    .from("spaces")
    .select("id, active")
    .eq("short_id", "open")
    .maybeSingle();
  if (existing) return existing;

  const { data: created } = await supabaseAdmin
    .from("spaces")
    .insert({
      short_id: "open",
      name: "Nearby · Open",
      category: "other",
      description: "Everyone nearby with presence switched on.",
      active: true,
    })
    .select("id, active")
    .maybeSingle();

  return created ?? null;
}

export async function findOwnedSpaceOrNull(
  event: H3Event,
  shortId: string,
  userId: string,
  anonToken: string | undefined,
  forbiddenMessage: string,
) {
  if (shortId === "open") {
    throw createError({ statusCode: 403, statusMessage: forbiddenMessage });
  }
  const baseIdentity = await resolveIdentity(event, anonToken);
  const identity = { ...baseIdentity, userId };
  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select("id, short_id, host_id, host_device_id")
    .eq("short_id", shortId)
    .maybeSingle();

  if (!space) return null;
  if (!isSpaceHost(space, identity)) {
    throw createError({ statusCode: 403, statusMessage: forbiddenMessage });
  }
  return { space };
}
