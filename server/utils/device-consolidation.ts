import { DM_REFUND_MS, WAVE_REFUND_MS } from "../../shared/matchbox/types";
import { getDbPool } from "./db";
import { parseDevicePresence, serializeDevicePresence, type DevicePresenceMeta } from "./spaces";

/**
 * Merges Radar presence, active 24h Hi/DM cooldown logs, and pending DM opening notes
 * from retiring source devices into the target device's presence metadata.
 */
export function mergePresenceMeta(
  targetRaw: string | null | undefined,
  sourceRaws: Array<string | null | undefined>,
): string {
  const now = Date.now();
  const base = parseDevicePresence(targetRaw);

  const waveToSet = new Set<string>(base.waveTo ?? []);
  const waveLogMap = new Map<string, NonNullable<DevicePresenceMeta["waveLog"]>[number]>();
  for (const e of base.waveLog ?? []) {
    if (now - e.at < WAVE_REFUND_MS * 2) {
      waveLogMap.set(`${e.toUserId ?? e.toDeviceId}:${e.at}`, e);
    }
  }

  const dmLogMap = new Map<string, NonNullable<DevicePresenceMeta["dmLog"]>[number]>();
  for (const e of base.dmLog ?? []) {
    if (now - e.at < DM_REFUND_MS * 2) {
      dmLogMap.set(e.requestId, e);
    }
  }

  const dmNotes: NonNullable<DevicePresenceMeta["dmNotes"]> = { ...(base.dmNotes ?? {}) };
  const merged: DevicePresenceMeta = { ...base };

  for (const raw of sourceRaws) {
    if (!raw) continue;
    const src = parseDevicePresence(raw);

    for (const id of src.waveTo ?? []) waveToSet.add(id);
    for (const e of src.waveLog ?? []) {
      if (now - e.at < WAVE_REFUND_MS * 2) {
        waveLogMap.set(`${e.toUserId ?? e.toDeviceId}:${e.at}`, e);
      }
    }
    for (const e of src.dmLog ?? []) {
      if (now - e.at < DM_REFUND_MS * 2 && !dmLogMap.has(e.requestId)) {
        dmLogMap.set(e.requestId, e);
      }
    }
    for (const [reqId, entry] of Object.entries(src.dmNotes ?? {})) {
      if (!dmNotes[reqId]) dmNotes[reqId] = entry;
    }

    if (!merged.caption && src.caption) merged.caption = src.caption;
    if (merged.anonymity === undefined && src.anonymity !== undefined) merged.anonymity = src.anonymity;
    if (!merged.avatarSeed && src.avatarSeed) merged.avatarSeed = src.avatarSeed;
    if (!merged.avatarConfig && src.avatarConfig) merged.avatarConfig = src.avatarConfig;
    if (!merged.displayHint && src.displayHint) merged.displayHint = src.displayHint;
    if (merged.lat === undefined && src.lat !== undefined && src.lng !== undefined) {
      merged.lat = src.lat;
      merged.lng = src.lng;
      if (!merged.locationLabel && src.locationLabel) merged.locationLabel = src.locationLabel;
    }
    if (merged.radiusKm === undefined && src.radiusKm !== undefined) merged.radiusKm = src.radiusKm;
    if (!merged.filterGenders && src.filterGenders) merged.filterGenders = src.filterGenders;
    if (merged.filterMinAge === undefined && src.filterMinAge !== undefined) {
      merged.filterMinAge = src.filterMinAge;
    }
    if (merged.filterMaxAge === undefined && src.filterMaxAge !== undefined) {
      merged.filterMaxAge = src.filterMaxAge;
    }
    if ((!merged.joinedSpaceIds || merged.joinedSpaceIds.length <= 1) && src.joinedSpaceIds?.length) {
      merged.joinedSpaceIds = Array.from(
        new Set([...(merged.joinedSpaceIds ?? ["open"]), ...src.joinedSpaceIds]),
      );
    }
    if ((!merged.activeSpaceIds || merged.activeSpaceIds.length === 0) && src.activeSpaceIds?.length) {
      merged.activeSpaceIds = src.activeSpaceIds;
    }
  }

  return serializeDevicePresence({
    ...merged,
    waveTo: Array.from(waveToSet).slice(-50),
    waveLog: Array.from(waveLogMap.values())
      .sort((a, b) => a.at - b.at)
      .slice(-40),
    dmLog: Array.from(dmLogMap.values())
      .sort((a, b) => a.at - b.at)
      .slice(-20),
    dmNotes,
  });
}

/**
 * Ensures the user has a single canonical Personal Contact QR (`kind = 'contact'`)
 * and moves it onto `targetDeviceId` without hitting `qr_codes_contact_per_device`.
 */
export async function reconcileContactQrsForUser(options: {
  userId: string;
  targetDeviceId: string;
  deviceIds: string[];
}): Promise<void> {
  const { userId, targetDeviceId, deviceIds } = options;
  const pool = getDbPool();
  const allContactRows = new Map<
    string,
    { id: string; owner_id: string | null; owner_device_id: string | null; created_at: string }
  >();

  const byUserRes = await pool.query(
    `SELECT id, owner_id, owner_device_id, created_at
     FROM public.qr_codes
     WHERE kind = 'contact' AND owner_id = $1::uuid`,
    [userId],
  );
  for (const r of byUserRes.rows as Array<{
    id: string;
    owner_id: string | null;
    owner_device_id: string | null;
    created_at: string | Date;
  }>) {
    allContactRows.set(r.id, {
      ...r,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    });
  }

  if (deviceIds.length > 0) {
    const byDevsRes = await pool.query(
      `SELECT id, owner_id, owner_device_id, created_at
       FROM public.qr_codes
       WHERE kind = 'contact' AND owner_device_id = ANY($1::uuid[])`,
      [deviceIds],
    );
    for (const r of byDevsRes.rows as Array<{
      id: string;
      owner_id: string | null;
      owner_device_id: string | null;
      created_at: string | Date;
    }>) {
      if (!r.owner_id || r.owner_id === userId) {
        allContactRows.set(r.id, {
          ...r,
          created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
        });
      }
    }
  }

  if (allContactRows.size === 0) return;

  const sorted = Array.from(allContactRows.values()).sort((a, b) => {
    const aOwned = a.owner_id === userId ? 0 : 1;
    const bOwned = b.owner_id === userId ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    return Date.parse(a.created_at) - Date.parse(b.created_at);
  });

  const canonical = sorted[0]!;
  const duplicates = sorted.slice(1).map((r) => r.id);

  if (duplicates.length > 0) {
    await pool.query(`DELETE FROM public.qr_codes WHERE id = ANY($1::uuid[])`, [duplicates]);
  }

  if (canonical.owner_id !== userId || canonical.owner_device_id !== targetDeviceId) {
    await pool.query(
      `UPDATE public.qr_codes SET owner_id = $2::uuid, owner_device_id = $3::uuid WHERE id = $1::uuid`,
      [canonical.id, userId, targetDeviceId],
    );
  }
}

/**
 * Atomically migrates all server references, metadata, Notes, chats, requests,
 * and Spaces from retiring `sourceDeviceIds` into `targetDeviceId` + `userId`.
 */
export async function migrateDevicesIntoTarget(options: {
  userId: string;
  targetDeviceId: string;
  sourceDeviceIds: string[];
}): Promise<number> {
  const { userId, targetDeviceId } = options;
  const sourceDeviceIds = Array.from(
    new Set(options.sourceDeviceIds.filter((id) => Boolean(id) && id !== targetDeviceId)),
  );
  if (sourceDeviceIds.length === 0) return 0;

  const pool = getDbPool();
  const devRes = await pool.query(
    `SELECT id, label, user_id FROM public.devices WHERE id = ANY($1::uuid[])`,
    [[targetDeviceId, ...sourceDeviceIds]],
  );
  const devRows = devRes.rows as Array<{
    id: string;
    label: string | null;
    user_id: string | null;
  }>;

  const targetDev = devRows.find((d) => d.id === targetDeviceId);
  const ownedSources = devRows.filter(
    (d) => sourceDeviceIds.includes(d.id) && (!d.user_id || d.user_id === userId),
  );
  const validSourceIds = ownedSources.map((d) => d.id);
  if (validSourceIds.length === 0) return 0;

  const mergedLabel = targetDev
    ? mergePresenceMeta(
        targetDev.label,
        ownedSources.map((d) => d.label),
      )
    : null;

  const rpcRes = await pool.query(
    `SELECT public.migrate_devices_into_target_atomic($1::uuid, $2::uuid, $3::uuid[], $4::text) AS count`,
    [userId, targetDeviceId, validSourceIds, mergedLabel],
  );
  const rpcCount = Number(rpcRes.rows[0]?.count ?? validSourceIds.length);
  return Number.isFinite(rpcCount) ? rpcCount : validSourceIds.length;
}
