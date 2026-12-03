import { DM_REFUND_MS, WAVE_REFUND_MS } from "../../shared/matchbox/types";
import { parseDevicePresence, serializeDevicePresence, type DevicePresenceMeta } from "./spaces";
import { supabaseAdmin } from "./supabase";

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
 * and moves it onto `targetDeviceId` (or removes duplicates without hitting the
 * `qr_codes_contact_per_device` unique constraint).
 */
export async function reconcileContactQrsForUser(options: {
  userId: string;
  targetDeviceId: string;
  deviceIds: string[];
}): Promise<void> {
  const { userId, targetDeviceId, deviceIds } = options;
  const allContactRows = new Map<string, { id: string; owner_id: string | null; owner_device_id: string | null; created_at: string }>();

  const { data: byUser } = await supabaseAdmin
    .from("qr_codes")
    .select("id, owner_id, owner_device_id, created_at")
    .eq("kind", "contact")
    .eq("owner_id", userId);
  for (const r of byUser ?? []) allContactRows.set(r.id, r);

  if (deviceIds.length > 0) {
    const { data: byDevs } = await supabaseAdmin
      .from("qr_codes")
      .select("id, owner_id, owner_device_id, created_at")
      .eq("kind", "contact")
      .in("owner_device_id", deviceIds);
    for (const r of byDevs ?? []) {
      if (!r.owner_id || r.owner_id === userId) {
        allContactRows.set(r.id, r);
      }
    }
  }

  if (allContactRows.size === 0) return;

  // Prefer oldest code already owned by userId so printed/shared QR links stay permanent
  const sorted = Array.from(allContactRows.values()).sort((a, b) => {
    const aOwned = a.owner_id === userId ? 0 : 1;
    const bOwned = b.owner_id === userId ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    return Date.parse(a.created_at) - Date.parse(b.created_at);
  });

  const canonical = sorted[0]!;
  const duplicates = sorted.slice(1).map((r) => r.id);

  // Delete duplicate contact QR rows BEFORE updating owner_device_id on canonical
  // to avoid unique index `qr_codes_contact_per_device` conflicts.
  if (duplicates.length > 0) {
    await supabaseAdmin.from("qr_codes").delete().in("id", duplicates);
  }

  if (canonical.owner_id !== userId || canonical.owner_device_id !== targetDeviceId) {
    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId, owner_device_id: targetDeviceId })
      .eq("id", canonical.id);
  }
}

/**
 * Safely migrates all server references, metadata, Notes, chats, requests,
 * and Spaces from retiring `sourceDeviceIds` into `targetDeviceId` + `userId`
 * BEFORE deleting the source `devices` rows (preventing FK cascade data loss
 * and unique-constraint conflicts).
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

  // 1. Merge Radar metadata, 24h Hi/DM cooldown logs & pending DM notes onto target device
  const { data: devRows } = await supabaseAdmin
    .from("devices")
    .select("id, label, user_id")
    .in("id", [targetDeviceId, ...sourceDeviceIds]);

  const targetDev = devRows?.find((d) => d.id === targetDeviceId);
  const ownedSources = (devRows ?? []).filter(
    (d) => sourceDeviceIds.includes(d.id) && (!d.user_id || d.user_id === userId),
  );
  const validSourceIds = ownedSources.map((d) => d.id);
  if (validSourceIds.length === 0) return 0;

  if (targetDev) {
    const mergedLabel = mergePresenceMeta(
      targetDev.label,
      ownedSources.map((d) => d.label),
    );
    const { data: rpcCount, error: rpcErr } = await supabaseAdmin.rpc(
      "migrate_devices_into_target_atomic",
      {
        p_user_id: userId,
        p_target_device_id: targetDeviceId,
        p_source_device_ids: validSourceIds,
        p_merged_label: mergedLabel,
      },
    );
    if (!rpcErr) {
      return typeof rpcCount === "number" ? rpcCount : validSourceIds.length;
    }
    if (rpcErr.code !== "42883") {
      throw new Error(`Device migration failed: ${rpcErr.message}`);
    }

    const { error: targetUpdErr } = await supabaseAdmin
      .from("devices")
      .update({ label: mergedLabel, user_id: userId })
      .eq("id", targetDeviceId);
    if (targetUpdErr) throw new Error(`Failed updating target device: ${targetUpdErr.message}`);
  }

  // Fallback path for environments before Migration 06 is applied: abort on any error
  const nowIso = new Date().toISOString();
  const { data: chatsA, error: chatsAErr } = await supabaseAdmin
    .from("chats")
    .select("id, participant_b_id, bound_at")
    .in("device_a", validSourceIds);
  if (chatsAErr) throw new Error(chatsAErr.message);
  for (const c of chatsA ?? []) {
    const { error: updErr } = await supabaseAdmin
      .from("chats")
      .update({
        device_a: targetDeviceId,
        participant_a_id: userId,
        ...(c.participant_b_id != null && !c.bound_at ? { bound_at: nowIso } : {}),
      })
      .eq("id", c.id);
    if (updErr) throw new Error(updErr.message);
  }

  const { data: chatsB, error: chatsBErr } = await supabaseAdmin
    .from("chats")
    .select("id, participant_a_id, bound_at")
    .in("device_b", validSourceIds);
  if (chatsBErr) throw new Error(chatsBErr.message);
  for (const c of chatsB ?? []) {
    const { error: updErr } = await supabaseAdmin
      .from("chats")
      .update({
        device_b: targetDeviceId,
        participant_b_id: userId,
        ...(c.participant_a_id != null && !c.bound_at ? { bound_at: nowIso } : {}),
      })
      .eq("id", c.id);
    if (updErr) throw new Error(updErr.message);
  }

  await reconcileContactQrsForUser({
    userId,
    targetDeviceId,
    deviceIds: [targetDeviceId, ...validSourceIds],
  });

  const { error: qrErr } = await supabaseAdmin
    .from("qr_codes")
    .update({ owner_id: userId, owner_device_id: targetDeviceId })
    .eq("kind", "note")
    .in("owner_device_id", validSourceIds);
  if (qrErr) throw new Error(qrErr.message);

  // 4. Reassign & deduplicate contact_requests before device delete (ON DELETE CASCADE & unique pair index)
  const allUserDevicesSet = new Set([targetDeviceId, ...validSourceIds]);

  const { data: existingTargetPendingOut } = await supabaseAdmin
    .from("contact_requests")
    .select("to_device")
    .eq("from_device", targetDeviceId)
    .eq("status", "pending");
  const pendingOutTargets = new Set((existingTargetPendingOut ?? []).map((r) => r.to_device));

  const { data: existingTargetPendingIn } = await supabaseAdmin
    .from("contact_requests")
    .select("from_device")
    .eq("to_device", targetDeviceId)
    .eq("status", "pending");
  const pendingInSenders = new Set((existingTargetPendingIn ?? []).map((r) => r.from_device));

  const { data: sourceOutReqs } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, to_device, status")
    .in("from_device", validSourceIds);
  for (const req of sourceOutReqs ?? []) {
    if (allUserDevicesSet.has(req.to_device)) {
      await supabaseAdmin.from("contact_requests").delete().eq("id", req.id);
      continue;
    }
    if (req.status === "pending") {
      if (pendingOutTargets.has(req.to_device)) {
        await supabaseAdmin.from("contact_requests").delete().eq("id", req.id);
        continue;
      }
      pendingOutTargets.add(req.to_device);
    }
    await supabaseAdmin
      .from("contact_requests")
      .update({ from_device: targetDeviceId, from_user: userId })
      .eq("id", req.id);
  }

  const { data: sourceInReqs } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, to_device, status")
    .in("to_device", validSourceIds);
  for (const req of sourceInReqs ?? []) {
    if (allUserDevicesSet.has(req.from_device)) {
      await supabaseAdmin.from("contact_requests").delete().eq("id", req.id);
      continue;
    }
    if (req.status === "pending") {
      if (pendingInSenders.has(req.from_device)) {
        await supabaseAdmin.from("contact_requests").delete().eq("id", req.id);
        continue;
      }
      pendingInSenders.add(req.from_device);
    }
    await supabaseAdmin
      .from("contact_requests")
      .update({ to_device: targetDeviceId, to_user: userId })
      .eq("id", req.id);
  }

  // 5. Reassign hosted spaces & offer redemptions
  await supabaseAdmin
    .from("spaces")
    .update({ host_id: userId, host_device_id: targetDeviceId })
    .in("host_device_id", validSourceIds);

  await supabaseAdmin
    .from("offer_redemptions")
    .update({ redeemed_by_device: targetDeviceId })
    .in("redeemed_by_device", validSourceIds);

  // 6. Clean device-specific check-ins, pairing codes, challenges & stale push endpoints
  await supabaseAdmin.from("pool_checkins").delete().in("device_id", validSourceIds);
  await supabaseAdmin.from("push_subscriptions").delete().in("device_id", validSourceIds);
  await supabaseAdmin.from("device_challenges").delete().in("device_id", validSourceIds);
  await supabaseAdmin.from("pairing_codes").delete().in("source_device", validSourceIds);
  await supabaseAdmin
    .from("pairing_codes")
    .update({ claimed_by_device: null })
    .in("claimed_by_device", validSourceIds);

  // 7. Finally delete the retired devices safely (scoped to user_id = userId or NULL)
  await supabaseAdmin
    .from("devices")
    .delete()
    .in("id", validSourceIds)
    .or(`user_id.eq.${userId},user_id.is.null`);

  return validSourceIds.length;
}
