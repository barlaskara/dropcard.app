import type {
  ConsoleJobKey,
  ConsoleJobStatus,
} from "@dropnote/contracts";
import type {
  ScheduledJobConfigPatch,
  ScheduledJobConfigRecord,
  ScheduledJobsRepository,
  UnreadReminderCandidate,
} from "../ports/ScheduledJobsRepository";

export class InMemoryScheduledJobsRepository implements ScheduledJobsRepository {
  configs = new Map<ConsoleJobKey, ScheduledJobConfigRecord>();
  candidates: UnreadReminderCandidate[] = [];
  remindedUserIds: string[] = [];
  lockAvailable = true;
  purgeResult: Record<string, unknown> = { deleted_chats: 0 };
  purgeCalls: Array<{ pendingNoteDeleteDays: number; anonInactivityDeleteDays: number; dryRun: boolean }> = [];

  constructor() {
    const nowIso = new Date().toISOString();
    this.configs.set("email_unread_reminders", {
      job_key: "email_unread_reminders",
      label: "Unread Email Reminders",
      description: "Sends batched peer-blind digest emails to inactive registered users.",
      enabled: false,
      schedule_kind: "interval_minutes",
      interval_minutes: 60,
      run_hour_utc: null,
      batch_size: 20,
      params: { inactiveDays: 7, cooldownDays: 7 },
      last_run_at: null,
      last_status: null,
      last_summary: null,
      next_run_at: null,
      updated_by_email: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
    this.configs.set("db_purge", {
      job_key: "db_purge",
      label: "Expired Data Purge",
      description: "Runs public.purge_expired_data().",
      enabled: false,
      schedule_kind: "daily_utc",
      interval_minutes: 1440,
      run_hour_utc: 3,
      batch_size: 1,
      params: {},
      last_run_at: null,
      last_status: null,
      last_summary: null,
      next_run_at: null,
      updated_by_email: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  async listConfigs(): Promise<ScheduledJobConfigRecord[]> {
    return Array.from(this.configs.values()).map((c) => ({ ...c, params: { ...c.params } }));
  }

  async findConfig(jobKey: ConsoleJobKey): Promise<ScheduledJobConfigRecord | null> {
    const cfg = this.configs.get(jobKey);
    return cfg ? { ...cfg, params: { ...cfg.params } } : null;
  }

  async updateConfig(
    jobKey: ConsoleJobKey,
    patch: ScheduledJobConfigPatch,
  ): Promise<ScheduledJobConfigRecord | null> {
    const existing = this.configs.get(jobKey);
    if (!existing) return null;
    const next: ScheduledJobConfigRecord = {
      ...existing,
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.scheduleKind !== undefined ? { schedule_kind: patch.scheduleKind } : {}),
      ...(patch.intervalMinutes !== undefined ? { interval_minutes: patch.intervalMinutes } : {}),
      ...(patch.runHourUtc !== undefined ? { run_hour_utc: patch.runHourUtc } : {}),
      ...(patch.batchSize !== undefined ? { batch_size: patch.batchSize } : {}),
      ...(patch.params !== undefined ? { params: { ...patch.params } } : {}),
      ...(patch.nextRunAtIso !== undefined ? { next_run_at: patch.nextRunAtIso } : {}),
      ...(patch.updatedByEmail !== undefined ? { updated_by_email: patch.updatedByEmail } : {}),
      updated_at: new Date().toISOString(),
    };
    this.configs.set(jobKey, next);
    return { ...next, params: { ...next.params } };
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
    const existing = this.configs.get(jobKey);
    if (!existing) return;
    this.configs.set(jobKey, {
      ...existing,
      last_run_at: result.lastRunAtIso,
      last_status: result.lastStatus,
      last_summary: { ...result.lastSummary },
      next_run_at: result.nextRunAtIso,
      updated_at: result.lastRunAtIso,
    });
  }

  async claimUnreadReminderCandidates(input: {
    nowIso: string;
    inactiveDays: number;
    cooldownDays: number;
    batchSize: number;
    dryRun: boolean;
  }): Promise<{ lockAcquired: boolean; candidates: UnreadReminderCandidate[] }> {
    if (!this.lockAvailable) {
      return { lockAcquired: false, candidates: [] };
    }
    const alreadyReminded = new Set(this.remindedUserIds);
    const eligible = this.candidates
      .filter((c) => !alreadyReminded.has(c.userId))
      .slice(0, input.batchSize);

    if (!input.dryRun) {
      for (const c of eligible) {
        this.remindedUserIds.push(c.userId);
      }
    }
    return { lockAcquired: true, candidates: eligible };
  }

  async runPurgeExpiredData(input: {
    pendingNoteDeleteDays: number;
    anonInactivityDeleteDays: number;
    dryRun: boolean;
  }): Promise<Record<string, unknown>> {
    this.purgeCalls.push(input);
    return { ...this.purgeResult };
  }
}
