import { getDbPool } from "./db";
import { parseDevicePresence, serializeDevicePresence } from "./spaces";
import { cleanupChatArtifacts, isChatExpired } from "./cleanup";
import { isSafeIdentifierValue } from "./server-utils";

export async function findContactChat(
  deviceX: string | null | undefined,
  deviceY: string | null | undefined,
  options?: { userX?: string | null; userY?: string | null },
): Promise<string | null> {
  const userX = options?.userX ?? null;
  const userY = options?.userY ?? null;

  const clauses: string[] = [];
  const params: unknown[] = [];
  if (isSafeIdentifierValue(deviceX)) {
    params.push(deviceX);
    const idx = params.length;
    clauses.push(`device_a = $${idx}::uuid OR device_b = $${idx}::uuid`);
  }
  if (isSafeIdentifierValue(userX)) {
    params.push(userX);
    const idx = params.length;
    clauses.push(`participant_a_id = $${idx}::uuid OR participant_b_id = $${idx}::uuid`);
  }
  if (!clauses.length) return null;

  const res = await getDbPool().query(
    `SELECT id, kind, qr_code_id, device_a, device_b, participant_a_id, participant_b_id,
            anon_token_b, expires_at, last_activity_at, left_a_at, left_b_at, frozen_at
     FROM public.chats
     WHERE kind = 'contact'
       AND left_a_at IS NULL
       AND left_b_at IS NULL
       AND frozen_at IS NULL
       AND (${clauses.join(" OR ")})`,
    params,
  );

  const nowMs = Date.now();
  for (const c of res.rows as Array<{
    id: string;
    kind: string | null;
    qr_code_id: string | null;
    device_a: string | null;
    device_b: string | null;
    participant_a_id: string | null;
    participant_b_id: string | null;
    anon_token_b: string | null;
    expires_at: string | Date | null;
    last_activity_at: string | Date | null;
    left_a_at: string | Date | null;
    left_b_at: string | Date | null;
  }>) {
    const sideAMatchesX =
      c.participant_a_id != null
        ? Boolean(userX && c.participant_a_id === userX)
        : Boolean(deviceX && c.device_a === deviceX);
    const sideBMatchesX =
      c.participant_b_id != null
        ? Boolean(userX && c.participant_b_id === userX)
        : Boolean(deviceX && c.device_b === deviceX);

    if (!sideAMatchesX && !sideBMatchesX) continue;

    const otherMatchesY =
      (sideAMatchesX &&
        ((Boolean(deviceY) && c.device_b === deviceY) ||
          (Boolean(userY) && c.participant_b_id === userY))) ||
      (sideBMatchesX &&
        ((Boolean(deviceY) && c.device_a === deviceY) ||
          (Boolean(userY) && c.participant_a_id === userY)));

    if (!otherMatchesY) continue;

    const normalized = {
      ...c,
      expires_at: c.expires_at instanceof Date ? c.expires_at.toISOString() : c.expires_at,
      last_activity_at:
        c.last_activity_at instanceof Date
          ? c.last_activity_at.toISOString()
          : c.last_activity_at,
      left_a_at: c.left_a_at instanceof Date ? c.left_a_at.toISOString() : c.left_a_at,
      left_b_at: c.left_b_at instanceof Date ? c.left_b_at.toISOString() : c.left_b_at,
    };

    if (isChatExpired(normalized, nowMs)) {
      await cleanupChatArtifacts({
        chatId: c.id,
        qrCodeId: c.qr_code_id,
        wasPendingUnjoined:
          c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
        pruneExpiredDevices: false,
      }).catch(() => {});
      continue;
    }
    return c.id;
  }
  return null;
}

async function tokenForDevice(deviceId: string | null | undefined): Promise<string> {
  if (deviceId) {
    const res = await getDbPool().query(
      `SELECT legacy_anon_token FROM public.devices WHERE id = $1::uuid LIMIT 1`,
      [deviceId],
    );
    const token = res.rows[0]?.legacy_anon_token as string | null | undefined;
    if (token) return token;
  }
  return crypto.randomUUID();
}

async function findDmOpeningNote(
  fromDeviceId: string | null | undefined,
  fromUserId: string | null | undefined,
  requestId: string,
): Promise<{ deviceId: string; note: string } | null> {
  const pool = getDbPool();
  const candidateDevices: Array<{ id: string; label: string | null }> = [];
  if (fromDeviceId) {
    const devRes = await pool.query(
      `SELECT id, label FROM public.devices WHERE id = $1::uuid LIMIT 1`,
      [fromDeviceId],
    );
    if (devRes.rows[0]) candidateDevices.push(devRes.rows[0] as { id: string; label: string | null });
  }
  if (fromUserId) {
    const userRes = await pool.query(
      `SELECT id, label FROM public.devices WHERE user_id = $1::uuid`,
      [fromUserId],
    );
    for (const d of userRes.rows as Array<{ id: string; label: string | null }>) {
      if (!candidateDevices.some((x) => x.id === d.id)) {
        candidateDevices.push(d);
      }
    }
  }

  for (const dev of candidateDevices) {
    if (!dev.label) continue;
    const meta = parseDevicePresence(dev.label);
    const entry = meta.dmNotes?.[requestId];
    if (!entry?.note) continue;
    return { deviceId: dev.id, note: entry.note };
  }
  return null;
}

async function clearDmOpeningNote(deviceId: string, requestId: string): Promise<void> {
  const pool = getDbPool();
  const res = await pool.query(`SELECT label FROM public.devices WHERE id = $1::uuid LIMIT 1`, [
    deviceId,
  ]);
  const rawLabel = res.rows[0]?.label as string | null | undefined;
  if (!rawLabel) return;
  const meta = parseDevicePresence(rawLabel);
  if (!meta.dmNotes?.[requestId]) return;
  const remainingNotes = { ...(meta.dmNotes ?? {}) };
  delete remainingNotes[requestId];
  await pool.query(`UPDATE public.devices SET label = $2 WHERE id = $1::uuid`, [
    deviceId,
    serializeDevicePresence({ ...meta, dmNotes: remainingNotes }),
  ]);
}

export async function acceptRequest(
  requestId: string,
  options?: { accepterDeviceId?: string | null },
): Promise<string> {
  const pool = getDbPool();
  const nowIso = new Date().toISOString();
  const updRes = await pool.query(
    `UPDATE public.contact_requests
     SET status = 'accepted', updated_at = $2::timestamptz
     WHERE id = $1::uuid AND status = 'pending'
     RETURNING id, from_device, to_device, from_user, to_user`,
    [requestId, nowIso],
  );
  const req = updRes.rows[0] as
    | {
        id: string;
        from_device: string;
        to_device: string;
        from_user: string | null;
        to_user: string | null;
      }
    | undefined;

  if (!req) {
    const existingRes = await pool.query(
      `SELECT id, status, chat_id FROM public.contact_requests WHERE id = $1::uuid LIMIT 1`,
      [requestId],
    );
    const existingReq = existingRes.rows[0] as
      | { id: string; status: string; chat_id: string | null }
      | undefined;
    if (!existingReq) throw new Error("Request not found.");
    if (existingReq.status === "accepted" && existingReq.chat_id) {
      return existingReq.chat_id;
    }
    throw new Error("That request was already handled.");
  }

  const openingNoteEntry = await findDmOpeningNote(req.from_device, req.from_user, req.id);
  const existing = await findContactChat(req.from_device, req.to_device, {
    userX: req.from_user,
    userY: req.to_user,
  });

  const effectiveToDevice = options?.accepterDeviceId ?? req.to_device;

  let chatId = existing;
  if (!chatId) {
    const [tokA, tokB] = await Promise.all([
      tokenForDevice(req.from_device),
      tokenForDevice(effectiveToDevice),
    ]);
    const insRes = await pool.query(
      `INSERT INTO public.chats (
         kind, keep_a, keep_b, expires_at,
         device_a, device_b, participant_a_id, participant_b_id,
         anon_token_a, anon_token_b, bound_at
       )
       VALUES ('contact', true, true, NULL, $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7::timestamptz)
       RETURNING id`,
      [
        req.from_device,
        effectiveToDevice,
        req.from_user,
        req.to_user,
        tokA,
        tokB,
        new Date().toISOString(),
      ],
    );
    const chat = insRes.rows[0] as { id: string } | undefined;
    if (!chat) throw new Error("Could not open the contact chat.");
    chatId = chat.id;
  }

  await pool.query(
    `UPDATE public.contact_requests SET chat_id = $2::uuid, updated_at = $3::timestamptz WHERE id = $1::uuid`,
    [req.id, chatId, new Date().toISOString()],
  );

  if (openingNoteEntry) {
    const msgIso = new Date().toISOString();
    try {
      await pool.query(
        `INSERT INTO public.messages (chat_id, sender_slot, body, created_at)
         VALUES ($1::uuid, 'a', $2, $3::timestamptz)`,
        [chatId, openingNoteEntry.note, msgIso],
      );
      await pool.query(
        `UPDATE public.chats SET last_activity_at = $2::timestamptz WHERE id = $1::uuid`,
        [chatId, msgIso],
      );
      await clearDmOpeningNote(openingNoteEntry.deviceId, req.id).catch(() => {});
    } catch {
      // Non-fatal: chat is already open
    }
  }

  return chatId;
}
