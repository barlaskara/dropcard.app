import {
  computeAccountBalancesFromDevices,
  parseDevicePresence,
  serializeDevicePresence,
  SupabasePresenceRepository,
} from "@dropnote/backend";
import { avatarConfigSchema, genderOptionSchema, poolOfferInputSchema } from "@dropnote/contracts";
import { supabaseAdmin } from "./supabase";

export {
  computeAccountBalancesFromDevices,
  defaultRadiusKm,
  haversineKm,
  haversineMeters,
  parseDevicePresence,
  serializeDevicePresence,
  spaceSlug,
  type DevicePresenceMeta,
  type DmLogEntry,
  type DmNoteEntry,
  type WaveLogEntry,
} from "@dropnote/backend";

export const PoolOfferInputSchema = poolOfferInputSchema;
export const AvatarConfigSchema = avatarConfigSchema;
export const GenderSchema = genderOptionSchema;

/**
 * Computes account-wide rolling 24h Wave (10) & Direct Message (3) balances
 * across all devices linked to a signed-in user.
 */
export async function computeAccountBalances(userId: string) {
  const presenceRepo = new SupabasePresenceRepository({ supabase: supabaseAdmin });
  const nowMs = Date.now();
  const [devices, activeMatchCount] = await Promise.all([
    presenceRepo.listUserDevicesPresence(userId),
    presenceRepo.countActiveChatsForUser(userId, nowMs),
  ]);
  return computeAccountBalancesFromDevices(devices, activeMatchCount, nowMs);
}
