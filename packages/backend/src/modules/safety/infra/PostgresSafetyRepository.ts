import type { SafetyTargetKind, UserBlockSummaryDto } from "@dropnote/contracts";
import type { Pool } from "pg";
import type { ActorIdentity } from "../../../kernel/context";
import type {
  CreateAbuseReportInput,
  CreateBlockRecordInput,
  ResolvedSafetyTarget,
  SafetyRepository,
  SafetySnapshotMessage,
} from "../ports/SafetyRepository";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PostgresSafetyRepository implements SafetyRepository {
  constructor(private readonly getPool: () => Pool) {}

  async resolveTargetForActor(input: {
    actor: ActorIdentity;
    anonToken?: string | null;
    targetKind: SafetyTargetKind;
    targetId: string;
  }): Promise<ResolvedSafetyTarget | null> {
    const pool = this.getPool();
    const { actor, targetKind, targetId } = input;
    const anonToken = input.anonToken ?? actor.anonToken ?? null;

    if (targetKind === "chat") {
      if (!UUID_REGEX.test(targetId)) return null;

      const chatRes = await pool.query(
        `SELECT
           c.id,
           c.kind,
           c.created_at,
           c.anon_token_a,
           c.anon_token_b,
           c.device_a,
           c.device_b,
           c.participant_a_id,
           c.participant_b_id,
           qr.label AS qr_label,
           qr.message AS qr_message,
           da.user_id AS dev_a_user_id,
           db.user_id AS dev_b_user_id,
           pa.first_name AS peer_a_name,
           pb.first_name AS peer_b_name
         FROM public.chats c
         LEFT JOIN public.qr_codes qr ON qr.id = c.qr_code_id
         LEFT JOIN public.devices da ON da.id = c.device_a
         LEFT JOIN public.devices db ON db.id = c.device_b
         LEFT JOIN public.profiles pa ON pa.id = COALESCE(c.participant_a_id, da.user_id)
         LEFT JOIN public.profiles pb ON pb.id = COALESCE(c.participant_b_id, db.user_id)
         WHERE c.id = $1
         LIMIT 1`,
        [targetId],
      );

      const row = chatRes.rows[0] as
        | {
            id: string;
            kind: string;
            created_at: string | Date;
            anon_token_a: string;
            anon_token_b: string | null;
            device_a: string | null;
            device_b: string | null;
            participant_a_id: string | null;
            participant_b_id: string | null;
            qr_label: string | null;
            qr_message: string | null;
            dev_a_user_id: string | null;
            dev_b_user_id: string | null;
            peer_a_name: string | null;
            peer_b_name: string | null;
          }
        | undefined;
      if (!row) return null;

      const isA = Boolean(
        (actor.userId && row.participant_a_id === actor.userId) ||
          (actor.deviceId && row.device_a === actor.deviceId) ||
          (anonToken && row.anon_token_a === anonToken),
      );
      const isB = Boolean(
        (actor.userId && row.participant_b_id === actor.userId) ||
          (actor.deviceId && row.device_b === actor.deviceId) ||
          (anonToken && row.anon_token_b === anonToken),
      );

      if (!isA && !isB) return null;

      const peerUserId = isA
        ? row.participant_b_id ?? row.dev_b_user_id ?? null
        : row.participant_a_id ?? row.dev_a_user_id ?? null;
      const peerDeviceId = isA ? row.device_b : row.device_a;
      const peerName = isA ? row.peer_b_name : row.peer_a_name;
      const targetLabel =
        peerName?.trim() ||
        row.qr_label?.trim() ||
        (row.kind === "contact" ? "Contact" : "Note Sender");

      const msgRes = await pool.query(
        `SELECT id, sender_slot, body, created_at
         FROM public.messages
         WHERE chat_id = $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [row.id],
      );
      const snapshot: SafetySnapshotMessage[] = (
        msgRes.rows as Array<{
          id: string;
          sender_slot: string;
          body: string;
          created_at: string | Date;
        }>
      )
        .reverse()
        .map((m) => ({
          id: m.id,
          sender_slot: m.sender_slot,
          body: m.body,
          created_at:
            m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at),
        }));

      if (snapshot.length === 0 && row.qr_message) {
        snapshot.push({
          id: "opener",
          sender_slot: "a",
          body: row.qr_message,
          created_at:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : String(row.created_at),
        });
      }

      return {
        targetKind: "chat",
        sourceChatId: row.id,
        targetLabel,
        peerUserId,
        peerDeviceId,
        messageSnapshot: snapshot,
      };
    }

    if (targetKind === "peer") {
      if (!UUID_REGEX.test(targetId)) return null;
      const devRes = await pool.query(
        `SELECT d.id, d.user_id, d.label, p.first_name
         FROM public.devices d
         LEFT JOIN public.profiles p ON p.id = d.user_id
         WHERE d.id = $1
         LIMIT 1`,
        [targetId],
      );
      const dev = devRes.rows[0] as
        | { id: string; user_id: string | null; label: string | null; first_name: string | null }
        | undefined;
      if (!dev) return null;

      return {
        targetKind: "peer",
        sourceChatId: null,
        targetLabel: dev.first_name?.trim() || dev.label?.trim() || "Nearby Person",
        peerUserId: dev.user_id,
        peerDeviceId: dev.id,
        messageSnapshot: [],
      };
    }

    // targetKind === "note"
    const byUuid = UUID_REGEX.test(targetId);
    const noteRes = await pool.query(
      byUuid
        ? `SELECT id, short_id, label, message, owner_id, owner_device_id, created_at
           FROM public.qr_codes
           WHERE id = $1
           LIMIT 1`
        : `SELECT id, short_id, label, message, owner_id, owner_device_id, created_at
           FROM public.qr_codes
           WHERE short_id = $1
           LIMIT 1`,
      [targetId],
    );
    const qr = noteRes.rows[0] as
      | {
          id: string;
          short_id: string;
          label: string | null;
          message: string;
          owner_id: string | null;
          owner_device_id: string | null;
          created_at: string | Date;
        }
      | undefined;
    if (!qr) return null;

    let peerUserId = qr.owner_id;
    if (!peerUserId && qr.owner_device_id) {
      const ownerDev = await pool.query(
        `SELECT user_id FROM public.devices WHERE id = $1 LIMIT 1`,
        [qr.owner_device_id],
      );
      peerUserId = (ownerDev.rows[0] as { user_id: string | null } | undefined)?.user_id ?? null;
    }

    return {
      targetKind: "note",
      sourceChatId: null,
      targetLabel: qr.label?.trim() || `Note ${qr.short_id}`,
      peerUserId,
      peerDeviceId: qr.owner_device_id,
      messageSnapshot: [
        {
          id: qr.id,
          sender_slot: "a",
          body: qr.message,
          created_at:
            qr.created_at instanceof Date ? qr.created_at.toISOString() : String(qr.created_at),
        },
      ],
    };
  }

  async createBlock(input: CreateBlockRecordInput): Promise<{ id: string }> {
    const pool = this.getPool();
    if (input.blockerUserId && input.blockedUserId) {
      const res = await pool.query(
        `INSERT INTO public.user_blocks (
           blocker_user_id, blocker_device_id, blocked_user_id, blocked_device_id,
           source_kind, source_chat_id, target_label, reason
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (blocker_user_id, blocked_user_id)
           WHERE blocker_user_id IS NOT NULL AND blocked_user_id IS NOT NULL
         DO UPDATE SET
           blocker_device_id = COALESCE(EXCLUDED.blocker_device_id, public.user_blocks.blocker_device_id),
           blocked_device_id = COALESCE(EXCLUDED.blocked_device_id, public.user_blocks.blocked_device_id),
           reason = COALESCE(EXCLUDED.reason, public.user_blocks.reason)
         RETURNING id`,
        [
          input.blockerUserId,
          input.blockerDeviceId,
          input.blockedUserId,
          input.blockedDeviceId,
          input.sourceKind,
          input.sourceChatId,
          input.targetLabel,
          input.reason,
        ],
      );
      return { id: String((res.rows[0] as { id: string }).id) };
    }

    if (input.blockerDeviceId && input.blockedDeviceId) {
      const res = await pool.query(
        `INSERT INTO public.user_blocks (
           blocker_user_id, blocker_device_id, blocked_user_id, blocked_device_id,
           source_kind, source_chat_id, target_label, reason
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (blocker_device_id, blocked_device_id)
           WHERE blocker_device_id IS NOT NULL AND blocked_device_id IS NOT NULL
         DO UPDATE SET
           blocker_user_id = COALESCE(EXCLUDED.blocker_user_id, public.user_blocks.blocker_user_id),
           blocked_user_id = COALESCE(EXCLUDED.blocked_user_id, public.user_blocks.blocked_user_id),
           reason = COALESCE(EXCLUDED.reason, public.user_blocks.reason)
         RETURNING id`,
        [
          input.blockerUserId,
          input.blockerDeviceId,
          input.blockedUserId,
          input.blockedDeviceId,
          input.sourceKind,
          input.sourceChatId,
          input.targetLabel,
          input.reason,
        ],
      );
      return { id: String((res.rows[0] as { id: string }).id) };
    }

    const res = await pool.query(
      `INSERT INTO public.user_blocks (
         blocker_user_id, blocker_device_id, blocked_user_id, blocked_device_id,
         source_kind, source_chat_id, target_label, reason
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        input.blockerUserId,
        input.blockerDeviceId,
        input.blockedUserId,
        input.blockedDeviceId,
        input.sourceKind,
        input.sourceChatId,
        input.targetLabel,
        input.reason,
      ],
    );
    return { id: String((res.rows[0] as { id: string }).id) };
  }

  async listBlocks(actor: ActorIdentity): Promise<UserBlockSummaryDto[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT id, source_kind, target_label, reason, created_at
       FROM public.user_blocks
       WHERE ($1::uuid IS NOT NULL AND blocker_user_id = $1::uuid)
          OR ($2::uuid IS NOT NULL AND blocker_device_id = $2::uuid)
       ORDER BY created_at DESC`,
      [actor.userId, actor.deviceId],
    );
    return (
      res.rows as Array<{
        id: string;
        source_kind: SafetyTargetKind;
        target_label: string;
        reason: string | null;
        created_at: string | Date;
      }>
    ).map((r) => ({
      id: r.id,
      source_kind: r.source_kind,
      target_label: r.target_label,
      reason: r.reason,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  }

  async deleteBlock(input: { blockId: string; actor: ActorIdentity }): Promise<boolean> {
    const pool = this.getPool();
    const res = await pool.query(
      `DELETE FROM public.user_blocks
       WHERE id = $1::uuid
         AND (
           ($2::uuid IS NOT NULL AND blocker_user_id = $2::uuid)
           OR ($3::uuid IS NOT NULL AND blocker_device_id = $3::uuid)
         )`,
      [input.blockId, input.actor.userId, input.actor.deviceId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async isBlockedBetween(input: {
    actor: ActorIdentity;
    peerUserId?: string | null;
    peerDeviceId?: string | null;
  }): Promise<boolean> {
    const { actor, peerUserId = null, peerDeviceId = null } = input;
    if ((!actor.userId && !actor.deviceId) || (!peerUserId && !peerDeviceId)) {
      return false;
    }

    const pool = this.getPool();
    const res = await pool.query(
      `SELECT 1
       FROM public.user_blocks b
       WHERE (
         (
           ($1::uuid IS NOT NULL AND b.blocker_user_id = $1::uuid)
           OR ($2::uuid IS NOT NULL AND b.blocker_device_id = $2::uuid)
         )
         AND (
           ($3::uuid IS NOT NULL AND b.blocked_user_id = $3::uuid)
           OR ($4::uuid IS NOT NULL AND b.blocked_device_id = $4::uuid)
         )
       ) OR (
         (
           ($3::uuid IS NOT NULL AND b.blocker_user_id = $3::uuid)
           OR ($4::uuid IS NOT NULL AND b.blocker_device_id = $4::uuid)
         )
         AND (
           ($1::uuid IS NOT NULL AND b.blocked_user_id = $1::uuid)
           OR ($2::uuid IS NOT NULL AND b.blocked_device_id = $2::uuid)
         )
       )
       LIMIT 1`,
      [actor.userId, actor.deviceId, peerUserId, peerDeviceId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async getBlockedPeers(actor: ActorIdentity): Promise<{ userIds: string[]; deviceIds: string[] }> {
    if (!actor.userId && !actor.deviceId) {
      return { userIds: [], deviceIds: [] };
    }
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         blocker_user_id,
         blocker_device_id,
         blocked_user_id,
         blocked_device_id
       FROM public.user_blocks
       WHERE ($1::uuid IS NOT NULL AND (blocker_user_id = $1::uuid OR blocked_user_id = $1::uuid))
          OR ($2::uuid IS NOT NULL AND (blocker_device_id = $2::uuid OR blocked_device_id = $2::uuid))`,
      [actor.userId, actor.deviceId],
    );

    const userIds = new Set<string>();
    const deviceIds = new Set<string>();
    for (const row of res.rows as Array<{
      blocker_user_id: string | null;
      blocker_device_id: string | null;
      blocked_user_id: string | null;
      blocked_device_id: string | null;
    }>) {
      const iAmBlocker = Boolean(
        (actor.userId && row.blocker_user_id === actor.userId) ||
          (actor.deviceId && row.blocker_device_id === actor.deviceId),
      );
      if (iAmBlocker) {
        if (row.blocked_user_id) userIds.add(row.blocked_user_id);
        if (row.blocked_device_id) deviceIds.add(row.blocked_device_id);
      } else {
        if (row.blocker_user_id) userIds.add(row.blocker_user_id);
        if (row.blocker_device_id) deviceIds.add(row.blocker_device_id);
      }
    }

    return {
      userIds: Array.from(userIds),
      deviceIds: Array.from(deviceIds),
    };
  }

  async freezeChat(
    chatId: string,
    reason: string,
    actor?: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
  ): Promise<void> {
    const pool = this.getPool();
    await pool.query(
      `UPDATE public.chats
       SET frozen_at = COALESCE(frozen_at, now()),
           frozen_reason = COALESCE(frozen_reason, $2)
       WHERE id = $1::uuid`,
      [chatId, reason],
    );

    await pool.query(
      `DELETE FROM public.qr_codes q
       USING public.chats c
       WHERE c.id = $1::uuid
         AND q.id = c.qr_code_id
         AND q.kind = 'note'
         AND (
           q.claim_limit <= 1
           OR q.claims_used >= q.claim_limit
           OR ($2::uuid IS NOT NULL AND q.owner_id = $2::uuid)
           OR ($3::uuid IS NOT NULL AND q.owner_device_id = $3::uuid)
           OR ($4::text IS NOT NULL AND q.owner_anon_token = $4::text)
         )`,
      [chatId, actor?.userId ?? null, actor?.deviceId ?? null, actor?.anonToken ?? null],
    );
  }

  async createAbuseReport(input: CreateAbuseReportInput): Promise<{ id: string; inserted: boolean }> {
    const pool = this.getPool();
    const res = await pool.query(
      `INSERT INTO public.abuse_reports (
         reporter_user_id, reporter_device_id, reporter_key,
         reported_user_id, reported_device_id,
         target_kind, target_id, reason, note, message_snapshot
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT (reporter_key, reported_user_id) WHERE reported_user_id IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [
        input.reporterUserId,
        input.reporterDeviceId,
        input.reporterKey,
        input.reportedUserId,
        input.reportedDeviceId,
        input.targetKind,
        input.targetId,
        input.reason,
        input.note,
        JSON.stringify(input.messageSnapshot),
      ],
    );

    if ((res.rowCount ?? 0) > 0) {
      return { id: String((res.rows[0] as { id: string }).id), inserted: true };
    }

    const existing = await pool.query(
      `SELECT id FROM public.abuse_reports
       WHERE reporter_key = $1 AND reported_user_id = $2::uuid
       LIMIT 1`,
      [input.reporterKey, input.reportedUserId],
    );
    return {
      id: String((existing.rows[0] as { id: string } | undefined)?.id ?? crypto.randomUUID()),
      inserted: false,
    };
  }

  async countDistinctReportersAndSuspendIfNeeded(input: {
    reportedUserId: string;
    threshold: number;
    banReason: string;
  }): Promise<{ distinctReporters: number; suspendedNow: boolean; email: string | null }> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const countRes = await client.query(
        `SELECT COUNT(DISTINCT reporter_key)::int AS cnt
         FROM public.abuse_reports
         WHERE reported_user_id = $1::uuid`,
        [input.reportedUserId],
      );
      const distinctReporters = Number(
        (countRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0,
      );

      await client.query(
        `UPDATE public.users
         SET strike_count = $2
         WHERE id = $1::uuid`,
        [input.reportedUserId, distinctReporters],
      );

      let suspendedNow = false;
      let email: string | null = null;

      if (distinctReporters >= input.threshold) {
        const banRes = await client.query(
          `UPDATE public.users
           SET banned_at = COALESCE(banned_at, now()),
               ban_reason = COALESCE(ban_reason, $2)
           WHERE id = $1::uuid
             AND banned_at IS NULL
           RETURNING email, email_hmac`,
          [input.reportedUserId, input.banReason],
        );

        const row = banRes.rows[0] as { email: string | null; email_hmac: string | null } | undefined;
        if (row) {
          suspendedNow = true;
          email = row.email;

          if (row.email_hmac) {
            await client.query(
              `INSERT INTO public.banned_email_hashes (email_hmac, reason)
               VALUES ($1, $2)
               ON CONFLICT (email_hmac) DO NOTHING`,
              [row.email_hmac, input.banReason],
            );
          }

          await client.query(`DELETE FROM public.auth_sessions WHERE user_id = $1::uuid`, [
            input.reportedUserId,
          ]);
        }
      }

      await client.query("COMMIT");
      return { distinctReporters, suspendedNow, email };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
