import type {
  ConsoleJobKey,
  ConsoleJobScheduleKind,
  ConsoleJobStatus,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { toIso, toIsoOrNull } from "../../../kernel/pgHelpers";
import type {
  ScheduledJobConfigPatch,
  ScheduledJobConfigRecord,
  ScheduledJobsRepository,
  UnreadReminderCandidate,
} from "../ports/ScheduledJobsRepository";

function mapConfigRow(raw: Record<string, unknown>): ScheduledJobConfigRecord {
  const params =
    raw.params && typeof raw.params === "object" && !Array.isArray(raw.params)
      ? (raw.params as Record<string, unknown>)
      : {};
  const lastSummary =
    raw.last_summary && typeof raw.last_summary === "object" && !Array.isArray(raw.last_summary)
      ? (raw.last_summary as Record<string, unknown>)
      : null;

  return {
    job_key: raw.job_key as ConsoleJobKey,
    label: String(raw.label ?? raw.job_key),
    description: String(raw.description ?? ""),
    enabled: Boolean(raw.enabled),
    schedule_kind: (raw.schedule_kind as ConsoleJobScheduleKind) ?? "interval_minutes",
    interval_minutes: Number(raw.interval_minutes ?? 60),
    run_hour_utc: raw.run_hour_utc != null ? Number(raw.run_hour_utc) : null,
    batch_size: Number(raw.batch_size ?? 20),
    params,
    last_run_at: toIsoOrNull(raw.last_run_at as string | Date | null),
    last_status: (raw.last_status as ConsoleJobStatus | null) ?? null,
    last_summary: lastSummary,
    next_run_at: toIsoOrNull(raw.next_run_at as string | Date | null),
    updated_by_email: (raw.updated_by_email as string | null) ?? null,
    created_at: toIso(raw.created_at as string | Date),
    updated_at: toIso(raw.updated_at as string | Date),
  };
}

export class PostgresScheduledJobsRepository implements ScheduledJobsRepository {
  constructor(private readonly getPool: () => Pool) {}

  async listConfigs(): Promise<ScheduledJobConfigRecord[]> {
    const res = await this.getPool().query(
      `SELECT * FROM public.scheduled_job_configs ORDER BY job_key ASC`,
    );
    return res.rows.map((r) => mapConfigRow(r as Record<string, unknown>));
  }

  async findConfig(jobKey: ConsoleJobKey): Promise<ScheduledJobConfigRecord | null> {
    const res = await this.getPool().query(
      `SELECT * FROM public.scheduled_job_configs WHERE job_key = $1 LIMIT 1`,
      [jobKey],
    );
    return res.rows[0] ? mapConfigRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async updateConfig(
    jobKey: ConsoleJobKey,
    patch: ScheduledJobConfigPatch,
  ): Promise<ScheduledJobConfigRecord | null> {
    const sets: string[] = [];
    const vals: unknown[] = [jobKey];
    let idx = 2;

    if (patch.enabled !== undefined) {
      sets.push(`enabled = $${idx++}`);
      vals.push(patch.enabled);
    }
    if (patch.scheduleKind !== undefined) {
      sets.push(`schedule_kind = $${idx++}`);
      vals.push(patch.scheduleKind);
    }
    if (patch.intervalMinutes !== undefined) {
      sets.push(`interval_minutes = $${idx++}`);
      vals.push(patch.intervalMinutes);
    }
    if (patch.runHourUtc !== undefined) {
      sets.push(`run_hour_utc = $${idx++}`);
      vals.push(patch.runHourUtc);
    }
    if (patch.batchSize !== undefined) {
      sets.push(`batch_size = $${idx++}`);
      vals.push(patch.batchSize);
    }
    if (patch.params !== undefined) {
      sets.push(`params = $${idx++}::jsonb`);
      vals.push(JSON.stringify(patch.params));
    }
    if (patch.nextRunAtIso !== undefined) {
      sets.push(`next_run_at = $${idx++}::timestamptz`);
      vals.push(patch.nextRunAtIso);
    }
    if (patch.updatedByEmail !== undefined) {
      sets.push(`updated_by_email = $${idx++}`);
      vals.push(patch.updatedByEmail);
    }

    if (sets.length === 0) {
      return this.findConfig(jobKey);
    }

    const res = await this.getPool().query(
      `UPDATE public.scheduled_job_configs
       SET ${sets.join(", ")}
       WHERE job_key = $1
       RETURNING *`,
      vals,
    );
    return res.rows[0] ? mapConfigRow(res.rows[0] as Record<string, unknown>) : null;
  }

  async recordRunResult(
    jobKey: ConsoleJobKey,
    result: {
      lastRunAtIso: string;
      lastStatus: ConsoleJobStatus;
      lastSummary: Record<string, unknown>;
      nextRunAtIso: string | null;
    },
  ): Promise<void> {
    await this.getPool().query(
      `UPDATE public.scheduled_job_configs
       SET last_run_at = $2::timestamptz,
           last_status = $3,
           last_summary = $4::jsonb,
           next_run_at = $5::timestamptz
       WHERE job_key = $1`,
      [
        jobKey,
        result.lastRunAtIso,
        result.lastStatus,
        JSON.stringify(result.lastSummary),
        result.nextRunAtIso,
      ],
    );
  }

  async claimUnreadReminderCandidates(input: {
    nowIso: string;
    inactiveDays: number;
    cooldownDays: number;
    batchSize: number;
    dryRun: boolean;
  }): Promise<{ lockAcquired: boolean; candidates: UnreadReminderCandidate[] }> {
    const client = await this.getPool().connect();
    try {
      await client.query("BEGIN");

      const lockRes = await client.query(
        `SELECT pg_try_advisory_xact_lock(hashtext('dropnote:email_unread_reminders')) AS locked`,
      );
      if (!lockRes.rows[0]?.locked) {
        await client.query("ROLLBACK");
        return { lockAcquired: false, candidates: [] };
      }

      const res = await client.query(
        `
        WITH eligible_users AS (
          SELECT
            u.id AS user_id,
            u.email,
            u.last_unread_reminder_at
          FROM public.users u
          WHERE u.email_verified = true
            AND u.banned_at IS NULL
            AND u.email_reminders_enabled = true
            AND COALESCE(u.last_active_at, u.created_at) <= ($1::timestamptz - make_interval(days => $2::int))
            AND (
              u.last_unread_reminder_at IS NULL
              OR u.last_unread_reminder_at <= ($1::timestamptz - make_interval(days => $3::int))
            )
        ),
        unread_chats AS (
          SELECT
            eu.user_id,
            count(DISTINCT c.id)::int AS unread_chat_count
          FROM eligible_users eu
          JOIN public.chats c
            ON (
              (c.participant_a_id = eu.user_id AND c.left_a_at IS NULL)
              OR (c.participant_b_id = eu.user_id AND c.left_b_at IS NULL)
            )
           AND c.frozen_at IS NULL
          WHERE EXISTS (
            SELECT 1
            FROM public.messages m
            WHERE m.chat_id = c.id
              AND m.deleted_at IS NULL
              AND (
                (
                  c.participant_a_id = eu.user_id
                  AND m.sender_slot = 'b'
                  AND m.created_at > COALESCE(c.last_read_a_at, '-infinity'::timestamptz)
                )
                OR (
                  c.participant_b_id = eu.user_id
                  AND m.sender_slot = 'a'
                  AND m.created_at > COALESCE(c.last_read_b_at, '-infinity'::timestamptz)
                )
              )
              AND m.created_at <= ($1::timestamptz - make_interval(days => $2::int))
              AND m.created_at > COALESCE(eu.last_unread_reminder_at, '-infinity'::timestamptz)
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.user_blocks ub
            WHERE (
              ub.blocker_user_id = eu.user_id
              AND ub.blocked_user_id = CASE WHEN c.participant_a_id = eu.user_id THEN c.participant_b_id ELSE c.participant_a_id END
            )
            OR (
              ub.blocked_user_id = eu.user_id
              AND ub.blocker_user_id = CASE WHEN c.participant_a_id = eu.user_id THEN c.participant_b_id ELSE c.participant_a_id END
            )
          )
          GROUP BY eu.user_id
        ),
        pending_reqs AS (
          SELECT
            eu.user_id,
            count(*)::int AS pending_request_count
          FROM eligible_users eu
          JOIN public.contact_requests cr
            ON cr.to_user = eu.user_id
           AND cr.status = 'pending'
           AND cr.created_at <= ($1::timestamptz - make_interval(days => $2::int))
           AND cr.created_at > COALESCE(eu.last_unread_reminder_at, '-infinity'::timestamptz)
          GROUP BY eu.user_id
        )
        SELECT
          eu.user_id,
          eu.email,
          COALESCE(uc.unread_chat_count, 0)::int AS unread_chat_count,
          COALESCE(pr.pending_request_count, 0)::int AS pending_request_count
        FROM eligible_users eu
        LEFT JOIN unread_chats uc ON uc.user_id = eu.user_id
        LEFT JOIN pending_reqs pr ON pr.user_id = eu.user_id
        WHERE COALESCE(uc.unread_chat_count, 0) > 0
           OR COALESCE(pr.pending_request_count, 0) > 0
        ORDER BY eu.last_unread_reminder_at ASC NULLS FIRST, eu.user_id ASC
        LIMIT $4::int
        `,
        [input.nowIso, input.inactiveDays, input.cooldownDays, input.batchSize],
      );

      const candidates: UnreadReminderCandidate[] = res.rows.map((r) => {
        const row = r as Record<string, unknown>;
        return {
          userId: String(row.user_id),
          email: String(row.email),
          unreadChatCount: Number(row.unread_chat_count ?? 0),
          pendingRequestCount: Number(row.pending_request_count ?? 0),
        };
      });

      if (!input.dryRun && candidates.length > 0) {
        await client.query(
          `UPDATE public.users
           SET last_unread_reminder_at = $2::timestamptz
           WHERE id = ANY($1::uuid[])`,
          [candidates.map((c) => c.userId), input.nowIso],
        );
      }

      await client.query("COMMIT");
      return { lockAcquired: true, candidates };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async runPurgeExpiredData(input: {
    pendingNoteDeleteDays: number;
    anonInactivityDeleteDays: number;
    dryRun: boolean;
  }): Promise<Record<string, unknown>> {
    const client = await this.getPool().connect();
    try {
      if (input.dryRun) {
        await client.query("BEGIN");
        const res = await client.query(
          `SELECT public.purge_expired_data($1::int, $2::int) AS summary`,
          [input.pendingNoteDeleteDays, input.anonInactivityDeleteDays],
        );
        await client.query("ROLLBACK");
        const raw = res.rows[0]?.summary;
        return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      }
      const res = await client.query(
        `SELECT public.purge_expired_data($1::int, $2::int) AS summary`,
        [input.pendingNoteDeleteDays, input.anonInactivityDeleteDays],
      );
      const raw = res.rows[0]?.summary;
      return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    } catch (err) {
      if (input.dryRun) {
        await client.query("ROLLBACK").catch(() => {});
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
