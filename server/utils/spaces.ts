import {
  computeAccountBalancesFromDevices,
  PostgresPresenceRepository,
} from "@dropnote/backend";
import { avatarConfigSchema, genderOptionSchema, poolOfferInputSchema } from "@dropnote/contracts";
import { getDbPool } from "./db";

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
  const presenceRepo = new PostgresPresenceRepository({ getPool: () => getDbPool() });
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const [devices, activeMatchCount, activeWaves] = await Promise.all([
    presenceRepo.listUserDevicesPresence(userId),
    presenceRepo.countActiveChatsForUser(userId, nowMs),
    presenceRepo.listActiveOutgoingWaves(userId, nowIso),
  ]);
  return computeAccountBalancesFromDevices(devices, activeMatchCount, nowMs, activeWaves);
}
