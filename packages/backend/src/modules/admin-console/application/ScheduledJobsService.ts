import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  type ChatRetentionConfig,
  type ConsoleJobConfigDto,
  type ConsoleJobKey,
  type ConsoleJobRunOutput,
  type ConsoleJobScheduleKind,
  type ConsoleJobStatus,
  type ConsoleJobUpdateInput,
  type ConsoleJobUpdateOutput,
  type ConsoleJobsListOutput,
} from "@dropnote/contracts";
import {
  renderUnreadReminderEmail,
  resolveManagedEmailTemplate,
  signUnsubscribeToken,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import { NotFoundError } from "../../../kernel/errors";
import type {
  AdminConsoleActor,
  AdminConsoleRepository,
} from "../ports/AdminConsoleRepository";
import type {
  ScheduledJobConfigRecord,
  ScheduledJobsRepository,
} from "../ports/ScheduledJobsRepository";

export interface ScheduledJobsServiceDeps {
  repo: ScheduledJobsRepository;
  adminConsoleRepo?: AdminConsoleRepository;
  emailSender?: EmailSenderPort;
  emailTemplateStore?: EmailTemplateOverrideProvider;
  appUrl?: string;
  unsubscribeSecret?: string;
  chatRetention?: ChatRetentionConfig;
  now?: () => number;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

/**
 * Strips credentials, connection URIs, Bearer tokens, and newlines before persisting
 * job failure messages in `scheduled_job_configs.last_summary`.
 */
export function sanitizeJobErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown job error");
  return raw
    .replace(/\b(?:postgres(?:ql)?|smtps?|rediss?|https?):\/\/[^\s"'`]+/gi, "[REDACTED_URI]")
    .replace(/:\/\/[^/\s@]+@/g, "://[REDACTED]@")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 240) || "Job execution failed.";
}

function sanitizeAppUrl(raw: string | undefined): string {
  const candidate = raw?.trim() || "https://dropnote.ch";
  try {
    const u = new URL(candidate);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString().replace(/\/+$/, "");
    }
  } catch {
    // fallback
  }
  return "https://dropnote.ch";
}

export function computeNextRunAtIso(
  config: {
    enabled: boolean;
    schedule_kind: ConsoleJobScheduleKind;
    interval_minutes: number;
    run_hour_utc: number | null;
  },
  fromMs: number,
): string | null {
  if (!config.enabled) return null;
  if (config.schedule_kind === "daily_utc") {
    const hour = clampInt(config.run_hour_utc, 3, 0, 23);
    const next = new Date(fromMs);
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(hour);
    if (next.getTime() <= fromMs) {
      next.setUTCDate(next.getUTCDate() + 1);
    }
    return next.toISOString();
  }
  const intervalMin = clampInt(config.interval_minutes, 60, 15, 10080);
  return new Date(fromMs + intervalMin * 60_000).toISOString();
}

function mapConfigToDto(row: ScheduledJobConfigRecord): ConsoleJobConfigDto {
  return {
    jobKey: row.job_key,
    label: row.label,
    description: row.description,
    enabled: row.enabled,
    scheduleKind: row.schedule_kind,
    intervalMinutes: row.interval_minutes,
    runHourUtc: row.run_hour_utc,
    batchSize: row.batch_size,
    params: row.params,
    lastRunAt: row.last_run_at,
    lastStatus: row.last_status,
    lastSummary: row.last_summary,
    nextRunAt: row.next_run_at,
    updatedByEmail: row.updated_by_email,
    updatedAt: row.updated_at,
  };
}

export class ScheduledJobsService {
  private readonly repo: ScheduledJobsRepository;
  private readonly adminConsoleRepo?: AdminConsoleRepository;
  private readonly emailSender?: EmailSenderPort;
  private readonly emailTemplateStore?: EmailTemplateOverrideProvider;
  private readonly appUrl: string;
  private readonly unsubscribeSecret: string;
  private readonly chatRetention: ChatRetentionConfig;
  private readonly now: () => number;

  constructor(deps: ScheduledJobsServiceDeps) {
    this.repo = deps.repo;
    this.adminConsoleRepo = deps.adminConsoleRepo;
    this.emailSender = deps.emailSender;
    this.emailTemplateStore = deps.emailTemplateStore;
    this.appUrl = sanitizeAppUrl(deps.appUrl);
    this.unsubscribeSecret = deps.unsubscribeSecret?.trim() || "dropnote-dev-unsub-secret";
    this.chatRetention = deps.chatRetention ?? DEFAULT_CHAT_RETENTION_CONFIG;
    this.now = deps.now ?? (() => Date.now());
  }

  async listJobs(): Promise<ConsoleJobsListOutput> {
    const rows = await this.repo.listConfigs();
    return { jobs: rows.map(mapConfigToDto) };
  }

  async updateJob(
    admin: AdminConsoleActor,
    input: ConsoleJobUpdateInput,
  ): Promise<ConsoleJobUpdateOutput> {
    const existing = await this.repo.findConfig(input.jobKey);
    if (!existing) {
      throw new NotFoundError(`Scheduled job "${input.jobKey}" not found.`);
    }

    const nextEnabled = input.enabled ?? existing.enabled;
    const nextKind = input.scheduleKind ?? existing.schedule_kind;
    const nextInterval = input.intervalMinutes ?? existing.interval_minutes;
    const nextRunHourUtc =
      input.runHourUtc !== undefined ? input.runHourUtc : existing.run_hour_utc;
    const nextBatchSize = input.batchSize ?? existing.batch_size;
    const nextParams: Record<string, unknown> = { ...existing.params };
    if (input.inactiveDays !== undefined) {
      nextParams.inactiveDays = clampInt(input.inactiveDays, 7, 1, 90);
    }
    if (input.cooldownDays !== undefined) {
      nextParams.cooldownDays = clampInt(input.cooldownDays, 7, 1, 90);
    }

    const nextRunAtIso = computeNextRunAtIso(
      {
        enabled: nextEnabled,
        schedule_kind: nextKind,
        interval_minutes: nextInterval,
        run_hour_utc: nextRunHourUtc,
      },
      this.now(),
    );

    const updated = await this.repo.updateConfig(input.jobKey, {
      enabled: nextEnabled,
      scheduleKind: nextKind,
      intervalMinutes: nextInterval,
      runHourUtc: nextRunHourUtc,
      batchSize: nextBatchSize,
      params: nextParams,
      nextRunAtIso,
      updatedByEmail: admin.email,
    });
    if (!updated) {
      throw new NotFoundError(`Scheduled job "${input.jobKey}" not found.`);
    }

    if (this.adminConsoleRepo) {
      await this.adminConsoleRepo.insertAuditLog({
        adminUserId: admin.adminUserId,
        adminEmail: admin.email,
        action: "job_config_updated",
        targetType: "scheduled_job",
        targetId: input.jobKey,
        reason: nextEnabled ? "Enabled" : "Disabled",
        metadata: {
          enabled: nextEnabled,
          scheduleKind: nextKind,
          intervalMinutes: nextInterval,
          runHourUtc: nextRunHourUtc,
          batchSize: nextBatchSize,
        },
      });
    }

    return {
      ok: true,
      job: mapConfigToDto(updated),
    };
  }

  private async executeJob(
    config: ScheduledJobConfigRecord,
    options: { dryRun: boolean; updateSchedule: boolean },
  ): Promise<{ status: ConsoleJobStatus; summary: Record<string, unknown> }> {
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    let status: ConsoleJobStatus = "ok";
    let summary: Record<string, unknown> = {};

    try {
      if (config.job_key === "email_unread_reminders") {
        const inactiveDays = clampInt(config.params.inactiveDays, 7, 1, 90);
        const cooldownDays = clampInt(config.params.cooldownDays, 7, 1, 90);
        const batchSize = clampInt(config.batch_size, 20, 1, 50);

        const claim = await this.repo.claimUnreadReminderCandidates({
          nowIso,
          inactiveDays,
          cooldownDays,
          batchSize,
          dryRun: options.dryRun,
        });

        if (!claim.lockAcquired) {
          status = "skipped";
          summary = { reason: "lock_busy", dryRun: options.dryRun };
        } else if (options.dryRun) {
          status = "ok";
          summary = {
            dryRun: true,
            eligibleCount: claim.candidates.length,
            batchSize,
            inactiveDays,
            cooldownDays,
          };
        } else if (!this.emailSender) {
          status = "error";
          summary = {
            dryRun: false,
            error: "Email sender is not configured.",
            claimed: claim.candidates.length,
          };
        } else {
          let sent = 0;
          let failed = 0;
          for (const candidate of claim.candidates) {
            try {
              const token = signUnsubscribeToken(candidate.userId, this.unsubscribeSecret);
              const unsubscribeUrl = `${this.appUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
              const chats = Math.max(0, Math.floor(candidate.unreadChatCount));
              const requests = Math.max(0, Math.floor(candidate.pendingRequestCount));
              const parts: string[] = [];
              if (chats > 0) parts.push(`${chats} unread chat${chats === 1 ? "" : "s"}`);
              if (requests > 0) parts.push(`${requests} pending request${requests === 1 ? "" : "s"}`);
              const summaryPhrase = parts.length > 0 ? parts.join(" and ") : "unread activity";
              const rendered = await resolveManagedEmailTemplate({
                key: "unread_reminder",
                variables: {
                  summaryPhrase,
                  unreadChatCount: String(chats),
                  pendingRequestCount: String(requests),
                  appUrl: this.appUrl,
                  unsubscribeUrl,
                },
                templateStore: this.emailTemplateStore,
                fallback: () =>
                  renderUnreadReminderEmail({
                    unreadChatCount: candidate.unreadChatCount,
                    pendingRequestCount: candidate.pendingRequestCount,
                    appUrl: this.appUrl,
                    unsubscribeUrl,
                  }),
              });
              await this.emailSender.send({
                to: candidate.email,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                category: "unread_reminder",
                headers: {
                  "List-Unsubscribe": `<${unsubscribeUrl}>`,
                  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
                },
              });
              sent += 1;
            } catch {
              failed += 1;
            }
          }
          status = failed === 0 ? "ok" : sent > 0 ? "partial" : "error";
          summary = {
            dryRun: false,
            claimed: claim.candidates.length,
            sent,
            failed,
            batchSize,
            inactiveDays,
            cooldownDays,
          };
        }
      } else {
        const purgeSummary = await this.repo.runPurgeExpiredData({
          pendingNoteDeleteDays: this.chatRetention.pendingNoteDeleteDays,
          anonInactivityDeleteDays: this.chatRetention.anonUserInactivityDeleteDays,
          dryRun: options.dryRun,
        });
        status = purgeSummary.skipped === true ? "skipped" : "ok";
        summary = {
          dryRun: options.dryRun,
          ...purgeSummary,
        };
      }
    } catch (err) {
      status = "error";
      summary = {
        dryRun: options.dryRun,
        error: sanitizeJobErrorMessage(err),
      };
    }

    if (!options.dryRun) {
      const nextRunAtIso = options.updateSchedule
        ? computeNextRunAtIso(config, nowMs)
        : config.next_run_at;
      await this.repo.recordRunResult(config.job_key, {
        lastRunAtIso: nowIso,
        lastStatus: status,
        lastSummary: summary,
        nextRunAtIso,
      });
    }

    return { status, summary };
  }

  async runJob(
    jobKey: ConsoleJobKey,
    options: { dryRun?: boolean; triggeredBy?: AdminConsoleActor },
  ): Promise<ConsoleJobRunOutput> {
    const config = await this.repo.findConfig(jobKey);
    if (!config) {
      throw new NotFoundError(`Scheduled job "${jobKey}" not found.`);
    }
    const dryRun = Boolean(options.dryRun);
    const { status, summary } = await this.executeJob(config, {
      dryRun,
      updateSchedule: false,
    });

    if (options.triggeredBy && this.adminConsoleRepo) {
      await this.adminConsoleRepo.insertAuditLog({
        adminUserId: options.triggeredBy.adminUserId,
        adminEmail: options.triggeredBy.email,
        action: dryRun ? "job_dry_run" : "job_triggered",
        targetType: "scheduled_job",
        targetId: jobKey,
        reason: status,
        metadata: summary,
      });
    }

    return {
      ok: true,
      jobKey,
      dryRun,
      status,
      summary,
    };
  }

  async tickDueJobs(): Promise<{
    ok: true;
    checkedAt: string;
    results: Array<{
      jobKey: ConsoleJobKey;
      ran: boolean;
      status?: ConsoleJobStatus;
      reason?: string;
      summary?: Record<string, unknown>;
    }>;
  }> {
    const nowMs = this.now();
    const configs = await this.repo.listConfigs();
    const results: Array<{
      jobKey: ConsoleJobKey;
      ran: boolean;
      status?: ConsoleJobStatus;
      reason?: string;
      summary?: Record<string, unknown>;
    }> = [];

    for (const cfg of configs) {
      if (!cfg.enabled) {
        results.push({ jobKey: cfg.job_key, ran: false, reason: "disabled" });
        continue;
      }
      const dueMs = cfg.next_run_at ? Date.parse(cfg.next_run_at) : Number.NEGATIVE_INFINITY;
      if (Number.isFinite(dueMs) && dueMs > nowMs) {
        results.push({ jobKey: cfg.job_key, ran: false, reason: "not_due" });
        continue;
      }

      const { status, summary } = await this.executeJob(cfg, {
        dryRun: false,
        updateSchedule: true,
      });
      results.push({
        jobKey: cfg.job_key,
        ran: true,
        status,
        summary,
      });
    }

    return {
      ok: true,
      checkedAt: new Date(nowMs).toISOString(),
      results,
    };
  }
}
