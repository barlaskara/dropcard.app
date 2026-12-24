import type {
  ConsoleJobKey,
  ConsoleJobScheduleKind,
  ConsoleJobStatus,
} from "@dropnote/contracts";

export interface ScheduledJobConfigRecord {
  job_key: ConsoleJobKey;
  label: string;
  description: string;
  enabled: boolean;
  schedule_kind: ConsoleJobScheduleKind;
  interval_minutes: number;
  run_hour_utc: number | null;
  batch_size: number;
  params: Record<string, unknown>;
  last_run_at: string | null;
  last_status: ConsoleJobStatus | null;
  last_summary: Record<string, unknown> | null;
  next_run_at: string | null;
  updated_by_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface UnreadReminderCandidate {
  userId: string;
  email: string;
  unreadChatCount: number;
  pendingRequestCount: number;
}

export interface ScheduledJobConfigPatch {
  enabled?: boolean;
  scheduleKind?: ConsoleJobScheduleKind;
  intervalMinutes?: number;
  runHourUtc?: number | null;
  batchSize?: number;
  params?: Record<string, unknown>;
  nextRunAtIso?: string | null;
  updatedByEmail?: string | null;
}

export interface ScheduledJobsRepository {
  listConfigs(): Promise<ScheduledJobConfigRecord[]>;
  findConfig(jobKey: ConsoleJobKey): Promise<ScheduledJobConfigRecord | null>;
  updateConfig(
    jobKey: ConsoleJobKey,
    patch: ScheduledJobConfigPatch,
  ): Promise<ScheduledJobConfigRecord | null>;
  recordRunResult(
    jobKey: ConsoleJobKey,
    result: {
      lastRunAtIso: string;
      lastStatus: ConsoleJobStatus;
      lastSummary: Record<string, unknown>;
      nextRunAtIso: string | null;
    },
  ): Promise<void>;
  /**
   * Finds eligible inactive users with unseen messages/requests and, when
   * `dryRun` is false, atomically stamps `last_unread_reminder_at = nowIso`
   * inside a short advisory-locked DB transaction so SMTP sends NEVER hold
   * open DB locks or transactions.
   */
  claimUnreadReminderCandidates(input: {
    nowIso: string;
    inactiveDays: number;
    cooldownDays: number;
    batchSize: number;
    dryRun: boolean;
  }): Promise<{ lockAcquired: boolean; candidates: UnreadReminderCandidate[] }>;
  runPurgeExpiredData(input: {
    pendingNoteDeleteDays: number;
    anonInactivityDeleteDays: number;
    dryRun: boolean;
  }): Promise<Record<string, unknown>>;
}
