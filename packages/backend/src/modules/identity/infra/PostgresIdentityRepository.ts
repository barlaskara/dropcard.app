import type { Pool } from "pg";
import { InternalError } from "../../../kernel/errors";
import { isValidUuid, toIso, toIsoOrNull } from "../../../kernel/pgHelpers";
import type { ObjectStoragePort } from "../../../kernel/storage";
import type { DeviceChallengeRecord, DeviceRecord } from "../domain/IdentityPolicy";
import type { DeletedChatTarget, IdentityRepository } from "../ports/IdentityPorts";

export interface PostgresIdentityRepositoryDeps {
  getPool: () => Pool;
  objectStorage?: ObjectStoragePort;
  cleanupPoolArtifacts: (spaceId: string, shortId: string) => Promise<void>;
  migrateDevicesIntoTarget: (args: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }) => Promise<number>;
  reconcileContactQrsForUser: (args: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }) => Promise<void>;
  deletePortableUser?: (userId: string) => Promise<{ email: string | null }>;
}

export class PostgresIdentityRepository implements IdentityRepository {
  constructor(private readonly deps: PostgresIdentityRepositoryDeps) {}

  async findDeviceById(deviceId: string): Promise<DeviceRecord | null> {
    if (!isValidUuid(deviceId)) return null;
    const res = await this.deps.getPool().query(
      `SELECT id, user_id, legacy_anon_token, revoked_at, public_key_jwk, last_seen_at
       FROM public.devices
       WHERE id = $1::uuid
       LIMIT 1`,
      [deviceId],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      ...row,
      revoked_at: toIsoOrNull(row.revoked_at),
      last_seen_at: toIsoOrNull(row.last_seen_at),
    } as DeviceRecord;
  }

  async touchUserLastActive(userId: string, nowIso: string): Promise<void> {
    const pool = this.deps.getPool();
    await pool.query(
      `UPDATE public.users
       SET last_active_at = $2::timestamptz
       WHERE id = $1::uuid
         AND (last_active_at IS NULL OR last_active_at < $2::timestamptz - INTERVAL '5 minutes')`,
      [userId, nowIso],
    );
  }

  async touchDeviceLastSeen(
    deviceId: string,
    nowIso: string,
    explicitUserId?: string | null,
  ): Promise<void> {
    const pool = this.deps.getPool();
    const res = await pool.query(
      `UPDATE public.devices
       SET last_seen_at = $2::timestamptz
       WHERE id = $1::uuid
         AND (last_seen_at IS NULL OR last_seen_at < $2::timestamptz - INTERVAL '5 minutes')
       RETURNING user_id`,
      [deviceId, nowIso],
    );
    const returnedUserId = (res.rows[0] as { user_id?: string | null } | undefined)?.user_id;
    const targetUserId = explicitUserId ?? returnedUserId;
    if (targetUserId) {
      await this.touchUserLastActive(targetUserId, nowIso);
    }
  }

  async createDeviceAndChallenge(input: {
    publicKeyJwk: Record<string, unknown>;
    platform: string | null;
    legacyAnonToken: string;
    nonce: string;
  }): Promise<{ deviceId: string; nonce: string }> {
    const pool = this.deps.getPool();
    const devRes = await pool.query(
      `INSERT INTO public.devices (public_key_jwk, platform, legacy_anon_token)
       VALUES ($1::jsonb, $2, $3)
       RETURNING id`,
      [JSON.stringify(input.publicKeyJwk), input.platform, input.legacyAnonToken],
    );
    const device = devRes.rows[0] as { id: string } | undefined;
    if (!device) {
      throw new InternalError("Could not register this device.");
    }

    await pool.query(`INSERT INTO public.device_challenges (nonce, device_id) VALUES ($1, $2::uuid)`, [
      input.nonce,
      device.id,
    ]);

    return { deviceId: device.id, nonce: input.nonce };
  }

  async deleteExpiredChallenges(deviceId: string, nowIso: string): Promise<void> {
    await this.deps
      .getPool()
      .query(
        `DELETE FROM public.device_challenges WHERE device_id = $1::uuid AND expires_at < $2::timestamptz`,
        [deviceId, nowIso],
      );
  }

  async insertChallenge(deviceId: string, nonce: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`INSERT INTO public.device_challenges (nonce, device_id) VALUES ($1, $2::uuid)`, [
        nonce,
        deviceId,
      ]);
  }

  async findChallengeByNonce(nonce: string): Promise<DeviceChallengeRecord | null> {
    const res = await this.deps.getPool().query(
      `SELECT nonce, device_id, expires_at, used_at
       FROM public.device_challenges
       WHERE nonce = $1
       LIMIT 1`,
      [nonce],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      ...row,
      expires_at: toIso(row.expires_at),
      used_at: toIsoOrNull(row.used_at),
    } as DeviceChallengeRecord;
  }

  async consumeChallengeAtomic(nonce: string, nowIso: string): Promise<boolean> {
    const res = await this.deps.getPool().query(
      `UPDATE public.device_challenges
       SET used_at = $2::timestamptz
       WHERE nonce = $1 AND used_at IS NULL
       RETURNING nonce`,
      [nonce, nowIso],
    );
    return res.rows.length > 0;
  }

  async deleteChallenge(nonce: string): Promise<void> {
    await this.deps.getPool().query(`DELETE FROM public.device_challenges WHERE nonce = $1`, [nonce]);
  }

  async bindDeviceAndUnclaimedArtifacts(input: {
    userId: string;
    deviceId: string;
    anonToken: string | null;
    nowIso: string;
  }): Promise<void> {
    const { userId, deviceId, anonToken, nowIso } = input;
    const pool = this.deps.getPool();

    await pool.query(
      `UPDATE public.devices SET user_id = $2::uuid, last_seen_at = $3::timestamptz WHERE id = $1::uuid`,
      [deviceId, userId, nowIso],
    );
    await pool.query(
      `UPDATE public.users SET last_active_at = $2::timestamptz WHERE id = $1::uuid`,
      [userId, nowIso],
    );

    const aClauses: string[] = [];
    const bClauses: string[] = [];
    const params: unknown[] = [];
    if (anonToken) {
      params.push(anonToken);
      const idx = params.length;
      aClauses.push(`anon_token_a = $${idx}`);
      bClauses.push(`anon_token_b = $${idx}`);
    }
    if (isValidUuid(deviceId)) {
      params.push(deviceId);
      const idx = params.length;
      aClauses.push(`device_a = $${idx}::uuid`);
      bClauses.push(`device_b = $${idx}::uuid`);
    }

    if (aClauses.length > 0) {
      const pIdx = params.length;
      await pool.query(
        `UPDATE public.chats
         SET participant_a_id = $${pIdx + 1}::uuid,
             device_a = $${pIdx + 2}::uuid,
             bound_at = CASE WHEN participant_b_id IS NOT NULL THEN $${pIdx + 3}::timestamptz ELSE bound_at END
         WHERE participant_a_id IS NULL AND (${aClauses.join(" OR ")})`,
        [...params, userId, deviceId, nowIso],
      );
      await pool.query(
        `UPDATE public.chats
         SET participant_b_id = $${pIdx + 1}::uuid,
             device_b = $${pIdx + 2}::uuid,
             bound_at = CASE WHEN participant_a_id IS NOT NULL THEN $${pIdx + 3}::timestamptz ELSE NULL END
         WHERE participant_b_id IS NULL AND (${bClauses.join(" OR ")})`,
        [...params, userId, deviceId, nowIso],
      );
    }

    if (anonToken) {
      await pool.query(
        `UPDATE public.qr_codes
         SET owner_id = $2::uuid, owner_device_id = $3::uuid
         WHERE owner_anon_token = $1 AND kind = 'note' AND owner_id IS NULL`,
        [anonToken, userId, deviceId],
      );
      await pool.query(
        `UPDATE public.qr_codes
         SET owner_id = $2::uuid
         WHERE owner_anon_token = $1 AND owner_id IS NULL`,
        [anonToken, userId],
      );
    }

    await pool.query(
      `UPDATE public.qr_codes SET owner_id = $2::uuid WHERE owner_device_id = $1::uuid AND owner_id IS NULL`,
      [deviceId, userId],
    );
    await pool.query(
      `UPDATE public.contact_requests SET from_user = $2::uuid WHERE from_device = $1::uuid AND from_user IS NULL`,
      [deviceId, userId],
    );
    await pool.query(
      `UPDATE public.contact_requests SET to_user = $2::uuid WHERE to_device = $1::uuid AND to_user IS NULL`,
      [deviceId, userId],
    );
    await pool.query(
      `UPDATE public.spaces SET host_id = $2::uuid WHERE host_device_id = $1::uuid AND host_id IS NULL`,
      [deviceId, userId],
    );
    await pool.query(
      `UPDATE public.pool_checkins SET user_id = $2::uuid WHERE device_id = $1::uuid AND user_id IS NULL`,
      [deviceId, userId],
    );
    await pool.query(
      `UPDATE public.push_subscriptions SET user_id = $2::uuid WHERE device_id = $1::uuid AND user_id IS NULL`,
      [deviceId, userId],
    );
  }

  async listUserDevices(
    userId: string,
  ): Promise<Array<{ id: string; last_seen_at: string | null }>> {
    const res = await this.deps.getPool().query(
      `SELECT id, last_seen_at FROM public.devices WHERE user_id = $1::uuid ORDER BY last_seen_at DESC`,
      [userId],
    );
    return (res.rows as Array<{ id: string; last_seen_at: string | Date | null }>).map((r) => ({
      id: r.id,
      last_seen_at: toIsoOrNull(r.last_seen_at),
    }));
  }

  async migrateDevicesIntoTarget(input: {
    userId: string;
    targetDeviceId: string;
    sourceDeviceIds: string[];
  }): Promise<number> {
    return this.deps.migrateDevicesIntoTarget(input);
  }

  async reconcileContactQrsForUser(input: {
    userId: string;
    targetDeviceId: string;
    deviceIds: string[];
  }): Promise<void> {
    await this.deps.reconcileContactQrsForUser(input);
  }

  async detachBrowserDevicePushAndCheckins(deviceId: string): Promise<void> {
    const pool = this.deps.getPool();
    await pool.query(`DELETE FROM public.push_subscriptions WHERE device_id = $1::uuid`, [deviceId]);
    await pool.query(`DELETE FROM public.pool_checkins WHERE device_id = $1::uuid`, [deviceId]);
  }

  async findOtherActiveUserDevice(
    userId: string,
    excludeDeviceId: string,
  ): Promise<string | null> {
    const res = await this.deps.getPool().query(
      `SELECT id FROM public.devices
       WHERE user_id = $1::uuid AND id <> $2::uuid
       ORDER BY last_seen_at DESC
       LIMIT 1`,
      [userId, excludeDeviceId],
    );
    return (res.rows[0]?.id as string | undefined) ?? null;
  }

  async deleteAnonymousDeviceArtifacts(input: {
    verifiedDeviceId: string | null;
    anonTokensToCheck: string[];
  }): Promise<{
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedNotes: number;
    deletedSpaces: number;
  }> {
    const { verifiedDeviceId, anonTokensToCheck } = input;
    const pool = this.deps.getPool();

    const deletedSpaceIds = new Set<string>();
    if (verifiedDeviceId) {
      const spRes = await pool.query(
        `SELECT id, short_id, host_id FROM public.spaces
         WHERE host_device_id = $1::uuid AND host_id IS NULL`,
        [verifiedDeviceId],
      );
      for (const sp of spRes.rows as Array<{ id: string; short_id: string; host_id: string | null }>) {
        if (sp.short_id === "open" || sp.host_id != null) continue;
        deletedSpaceIds.add(sp.id);
        await this.deps.cleanupPoolArtifacts(sp.id, sp.short_id).catch(() => {});
      }
    }

    const ownedQrIds = new Set<string>();
    if (verifiedDeviceId) {
      const qrRes = await pool.query(
        `SELECT id FROM public.qr_codes WHERE owner_device_id = $1::uuid AND owner_id IS NULL`,
        [verifiedDeviceId],
      );
      for (const q of qrRes.rows as Array<{ id: string }>) ownedQrIds.add(q.id);
    }
    if (anonTokensToCheck.length > 0) {
      const qrTokRes = await pool.query(
        `SELECT id FROM public.qr_codes
         WHERE owner_anon_token = ANY($1::text[]) AND owner_id IS NULL AND owner_device_id IS NULL`,
        [anonTokensToCheck],
      );
      for (const q of qrTokRes.rows as Array<{ id: string }>) ownedQrIds.add(q.id);
    }

    const chatIds = new Set<string>();
    const deletedChatTargets: DeletedChatTarget[] = [];

    const maybeQueueChat = (c: {
      id: string;
      device_a: string | null;
      device_b: string | null;
      participant_a_id: string | null;
      participant_b_id: string | null;
    }) => {
      if (chatIds.has(c.id)) return;
      chatIds.add(c.id);
      deletedChatTargets.push({
        chatId: c.id,
        deviceIds: [c.device_a, c.device_b],
        userIds: [c.participant_a_id, c.participant_b_id],
      });
    };

    if (verifiedDeviceId) {
      const cRes = await pool.query(
        `SELECT id, device_a, device_b, participant_a_id, participant_b_id
         FROM public.chats
         WHERE (device_a = $1::uuid AND participant_a_id IS NULL)
            OR (device_b = $1::uuid AND participant_b_id IS NULL)`,
        [verifiedDeviceId],
      );
      for (const c of cRes.rows as any[]) maybeQueueChat(c);
    }

    if (anonTokensToCheck.length > 0) {
      const tokARes = await pool.query(
        `SELECT id, device_a, device_b, participant_a_id, participant_b_id
         FROM public.chats
         WHERE anon_token_a = ANY($1::text[]) AND participant_a_id IS NULL`,
        [anonTokensToCheck],
      );
      for (const c of tokARes.rows as any[]) {
        if (c.device_a == null || (verifiedDeviceId != null && c.device_a === verifiedDeviceId)) {
          maybeQueueChat(c);
        }
      }

      const tokBRes = await pool.query(
        `SELECT id, device_a, device_b, participant_a_id, participant_b_id
         FROM public.chats
         WHERE anon_token_b = ANY($1::text[]) AND participant_b_id IS NULL`,
        [anonTokensToCheck],
      );
      for (const c of tokBRes.rows as any[]) {
        if (c.device_b == null || (verifiedDeviceId != null && c.device_b === verifiedDeviceId)) {
          maybeQueueChat(c);
        }
      }
    }

    if (ownedQrIds.size > 0) {
      const qrChatsRes = await pool.query(
        `SELECT id, device_a, device_b, participant_a_id, participant_b_id
         FROM public.chats
         WHERE qr_code_id = ANY($1::uuid[]) AND participant_a_id IS NULL`,
        [Array.from(ownedQrIds)],
      );
      for (const c of qrChatsRes.rows as any[]) maybeQueueChat(c);
    }

    const chatIdList = Array.from(chatIds);
    if (chatIdList.length > 0) {
      await pool.query(`DELETE FROM public.messages WHERE chat_id = ANY($1::uuid[])`, [chatIdList]);
      await pool.query(`DELETE FROM public.contact_requests WHERE chat_id = ANY($1::uuid[])`, [
        chatIdList,
      ]);
      await pool.query(`DELETE FROM public.chats WHERE id = ANY($1::uuid[])`, [chatIdList]);
    }

    const qrIdList = Array.from(ownedQrIds);
    if (qrIdList.length > 0) {
      await pool.query(
        `DELETE FROM public.qr_codes WHERE id = ANY($1::uuid[]) AND owner_id IS NULL`,
        [qrIdList],
      );
    }

    if (verifiedDeviceId) {
      await pool.query(
        `DELETE FROM public.contact_requests WHERE from_device = $1::uuid AND from_user IS NULL`,
        [verifiedDeviceId],
      );
      await pool.query(
        `DELETE FROM public.contact_requests WHERE to_device = $1::uuid AND to_user IS NULL`,
        [verifiedDeviceId],
      );
      await pool.query(
        `DELETE FROM public.pool_checkins WHERE device_id = $1::uuid AND user_id IS NULL`,
        [verifiedDeviceId],
      );
      await pool.query(
        `DELETE FROM public.push_subscriptions WHERE device_id = $1::uuid AND user_id IS NULL`,
        [verifiedDeviceId],
      );
      await pool.query(`DELETE FROM public.pairing_codes WHERE source_device = $1::uuid`, [
        verifiedDeviceId,
      ]);
      await pool.query(
        `UPDATE public.pairing_codes SET claimed_by_device = NULL WHERE claimed_by_device = $1::uuid`,
        [verifiedDeviceId],
      );
      await pool.query(`DELETE FROM public.device_challenges WHERE device_id = $1::uuid`, [
        verifiedDeviceId,
      ]);
      await pool.query(`DELETE FROM public.devices WHERE id = $1::uuid AND user_id IS NULL`, [
        verifiedDeviceId,
      ]);
    }

    return {
      deletedChatTargets,
      deletedChats: chatIdList.length,
      deletedNotes: qrIdList.length,
      deletedSpaces: deletedSpaceIds.size,
    };
  }

  async deleteAccountAndArtifacts(input: {
    userId: string;
    activeDeviceId: string | null;
    fallbackAnonToken: string | null;
  }): Promise<{
    ownedDeviceIds: string[];
    deletedChatTargets: DeletedChatTarget[];
    deletedChats: number;
    deletedSpaces: number;
    deletedNotes: number;
    deletedDevices: number;
    deletedEmail?: string | null;
  }> {
    const { userId, activeDeviceId, fallbackAnonToken } = input;
    const pool = this.deps.getPool();
    const deviceIds = new Set<string>();
    const anonTokens = new Set<string>();

    const userDevsRes = await pool.query(
      `SELECT id, user_id, legacy_anon_token FROM public.devices WHERE user_id = $1::uuid`,
      [userId],
    );
    for (const dev of userDevsRes.rows as Array<{ id: string; legacy_anon_token: string | null }>) {
      if (dev.id) deviceIds.add(dev.id);
      if (dev.legacy_anon_token) anonTokens.add(dev.legacy_anon_token);
    }

    let verifiedDeviceAnonToken: string | null = null;
    if (isValidUuid(activeDeviceId)) {
      const activeRes = await pool.query(
        `SELECT id, user_id, legacy_anon_token FROM public.devices WHERE id = $1::uuid LIMIT 1`,
        [activeDeviceId],
      );
      const activeDev = activeRes.rows[0] as
        | { id: string; user_id: string | null; legacy_anon_token: string | null }
        | undefined;
      if (activeDev && (!activeDev.user_id || activeDev.user_id === userId)) {
        deviceIds.add(activeDev.id);
        if (activeDev.legacy_anon_token) {
          anonTokens.add(activeDev.legacy_anon_token);
          verifiedDeviceAnonToken = activeDev.legacy_anon_token;
        }
      }
    }

    const fallbackUnboundToken =
      !verifiedDeviceAnonToken && fallbackAnonToken ? fallbackAnonToken : null;

    const ownedDeviceList = Array.from(deviceIds);
    const ownedAnonList = Array.from(anonTokens);

    const hostedSpaceMap = new Map<string, string>();
    const spUserRes = await pool.query(
      `SELECT id, short_id FROM public.spaces WHERE host_id = $1::uuid`,
      [userId],
    );
    for (const sp of spUserRes.rows as Array<{ id: string; short_id: string }>) {
      if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
    }
    if (ownedDeviceList.length > 0) {
      const spDevRes = await pool.query(
        `SELECT id, short_id FROM public.spaces WHERE host_device_id = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
      for (const sp of spDevRes.rows as Array<{ id: string; short_id: string }>) {
        if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
      }
    }
    for (const [spaceId, shortId] of hostedSpaceMap.entries()) {
      await this.deps.cleanupPoolArtifacts(spaceId, shortId);
    }

    const visitorKeys = [`user:${userId}`, ...ownedDeviceList.map((id) => `device:${id}`)];
    await pool.query(`DELETE FROM public.pool_checkins WHERE user_id = $1::uuid`, [userId]);
    await pool.query(`DELETE FROM public.pool_checkins WHERE visitor_key = ANY($1::text[])`, [
      visitorKeys,
    ]);
    await pool.query(`DELETE FROM public.offer_redemptions WHERE redeemed_by_user = $1::uuid`, [
      userId,
    ]);
    if (ownedDeviceList.length > 0) {
      await pool.query(`DELETE FROM public.pool_checkins WHERE device_id = ANY($1::uuid[])`, [
        ownedDeviceList,
      ]);
      await pool.query(
        `DELETE FROM public.offer_redemptions WHERE redeemed_by_device = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
    }

    const ownedQrIds = new Set<string>();
    const qrUserRes = await pool.query(
      `SELECT id FROM public.qr_codes WHERE owner_id = $1::uuid`,
      [userId],
    );
    for (const row of qrUserRes.rows as Array<{ id: string }>) ownedQrIds.add(row.id);

    if (ownedDeviceList.length > 0) {
      const qrDevRes = await pool.query(
        `SELECT id FROM public.qr_codes WHERE owner_device_id = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
      for (const row of qrDevRes.rows as Array<{ id: string }>) ownedQrIds.add(row.id);
    }
    if (ownedAnonList.length > 0) {
      const qrTokRes = await pool.query(
        `SELECT id FROM public.qr_codes
         WHERE owner_anon_token = ANY($1::text[]) AND (owner_id IS NULL OR owner_id = $2::uuid)`,
        [ownedAnonList, userId],
      );
      for (const row of qrTokRes.rows as Array<{ id: string }>) ownedQrIds.add(row.id);
    }
    if (fallbackUnboundToken) {
      const qrUnboundRes = await pool.query(
        `SELECT id FROM public.qr_codes
         WHERE owner_anon_token = $1 AND owner_id IS NULL AND owner_device_id IS NULL`,
        [fallbackUnboundToken],
      );
      for (const row of qrUnboundRes.rows as Array<{ id: string }>) ownedQrIds.add(row.id);
    }

    const chatIds = new Set<string>();
    const cUserRes = await pool.query(
      `SELECT id FROM public.chats WHERE participant_a_id = $1::uuid OR participant_b_id = $1::uuid`,
      [userId],
    );
    for (const c of cUserRes.rows as Array<{ id: string }>) chatIds.add(c.id);

    if (ownedDeviceList.length > 0) {
      const cDevRes = await pool.query(
        `SELECT id FROM public.chats WHERE device_a = ANY($1::uuid[]) OR device_b = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
      for (const c of cDevRes.rows as Array<{ id: string }>) chatIds.add(c.id);
    }
    if (ownedAnonList.length > 0) {
      const cTokRes = await pool.query(
        `SELECT id FROM public.chats
         WHERE (anon_token_a = ANY($1::text[]) AND (participant_a_id IS NULL OR participant_a_id = $2::uuid))
            OR (anon_token_b = ANY($1::text[]) AND (participant_b_id IS NULL OR participant_b_id = $2::uuid))`,
        [ownedAnonList, userId],
      );
      for (const c of cTokRes.rows as Array<{ id: string }>) chatIds.add(c.id);
    }
    if (fallbackUnboundToken) {
      const cUnboundRes = await pool.query(
        `SELECT id FROM public.chats
         WHERE (anon_token_a = $1 AND participant_a_id IS NULL AND device_a IS NULL)
            OR (anon_token_b = $1 AND participant_b_id IS NULL AND device_b IS NULL)`,
        [fallbackUnboundToken],
      );
      for (const c of cUnboundRes.rows as Array<{ id: string }>) chatIds.add(c.id);
    }
    if (ownedQrIds.size > 0) {
      const cQrRes = await pool.query(
        `SELECT id FROM public.chats WHERE qr_code_id = ANY($1::uuid[])`,
        [Array.from(ownedQrIds)],
      );
      for (const c of cQrRes.rows as Array<{ id: string }>) chatIds.add(c.id);
    }

    const chatIdList = Array.from(chatIds);
    const deletedChatTargets: DeletedChatTarget[] = [];
    if (chatIdList.length > 0) {
      const targetRes = await pool.query(
        `SELECT id, device_a, device_b, participant_a_id, participant_b_id
         FROM public.chats
         WHERE id = ANY($1::uuid[])`,
        [chatIdList],
      );
      const ownedDeviceSet = new Set(ownedDeviceList);
      for (const c of targetRes.rows as Array<{
        id: string;
        device_a: string | null;
        device_b: string | null;
        participant_a_id: string | null;
        participant_b_id: string | null;
      }>) {
        const peerDevices: Array<string | null> = [];
        const peerUsers: Array<string | null> = [];
        const isASelf =
          c.participant_a_id === userId || (c.device_a != null && ownedDeviceSet.has(c.device_a));
        const isBSelf =
          c.participant_b_id === userId || (c.device_b != null && ownedDeviceSet.has(c.device_b));
        if (!isASelf) {
          if (c.device_a) peerDevices.push(c.device_a);
          if (c.participant_a_id) peerUsers.push(c.participant_a_id);
        }
        if (!isBSelf) {
          if (c.device_b) peerDevices.push(c.device_b);
          if (c.participant_b_id) peerUsers.push(c.participant_b_id);
        }
        if (peerDevices.length > 0 || peerUsers.length > 0) {
          deletedChatTargets.push({
            chatId: c.id,
            deviceIds: peerDevices,
            userIds: peerUsers,
          });
        }
      }

      await pool.query(`DELETE FROM public.messages WHERE chat_id = ANY($1::uuid[])`, [chatIdList]);
      await pool.query(`DELETE FROM public.contact_requests WHERE chat_id = ANY($1::uuid[])`, [
        chatIdList,
      ]);
      await pool.query(`DELETE FROM public.chats WHERE id = ANY($1::uuid[])`, [chatIdList]);
    }

    const qrIdList = Array.from(ownedQrIds);
    if (qrIdList.length > 0) {
      await pool.query(`DELETE FROM public.qr_codes WHERE id = ANY($1::uuid[])`, [qrIdList]);
    }

    await pool.query(
      `DELETE FROM public.contact_requests WHERE from_user = $1::uuid OR to_user = $1::uuid`,
      [userId],
    );
    await pool.query(`DELETE FROM public.push_subscriptions WHERE user_id = $1::uuid`, [userId]);

    if (ownedDeviceList.length > 0) {
      await pool.query(
        `DELETE FROM public.contact_requests
         WHERE from_device = ANY($1::uuid[]) OR to_device = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
      await pool.query(`DELETE FROM public.push_subscriptions WHERE device_id = ANY($1::uuid[])`, [
        ownedDeviceList,
      ]);
      await pool.query(
        `DELETE FROM public.pairing_codes
         WHERE source_device = ANY($1::uuid[]) OR claimed_by_device = ANY($1::uuid[])`,
        [ownedDeviceList],
      );
      await pool.query(`DELETE FROM public.device_challenges WHERE device_id = ANY($1::uuid[])`, [
        ownedDeviceList,
      ]);
      await pool.query(`DELETE FROM public.devices WHERE id = ANY($1::uuid[])`, [ownedDeviceList]);
    }

    await pool.query(`DELETE FROM public.devices WHERE user_id = $1::uuid`, [userId]);
    await pool.query(`DELETE FROM public.profiles WHERE id = $1::uuid`, [userId]);

    if (this.deps.objectStorage && (this.deps.objectStorage.isConfigured?.() ?? true)) {
      await this.deps.objectStorage.deletePrefix(`${userId}/`).catch(() => {});
    }

    let deletedEmail: string | null = null;
    if (this.deps.deletePortableUser) {
      try {
        const deleted = await this.deps.deletePortableUser(userId);
        deletedEmail = deleted.email ?? null;
      } catch (err) {
        console.error("[account/delete] Failed to delete portable user:", err);
        throw new InternalError("Could not complete account deletion. Please try again.");
      }
    } else {
      try {
        const res = await pool.query(
          `DELETE FROM public.users WHERE id = $1::uuid RETURNING email`,
          [userId],
        );
        deletedEmail = (res.rows[0] as { email?: string | null } | undefined)?.email ?? null;
      } catch (err) {
        console.error("[account/delete] Failed to delete user:", err);
        throw new InternalError("Could not complete account deletion. Please try again.");
      }
    }

    return {
      ownedDeviceIds: ownedDeviceList,
      deletedChatTargets,
      deletedChats: chatIdList.length,
      deletedSpaces: hostedSpaceMap.size,
      deletedNotes: qrIdList.length,
      deletedDevices: ownedDeviceList.length,
      deletedEmail,
    };
  }
}
