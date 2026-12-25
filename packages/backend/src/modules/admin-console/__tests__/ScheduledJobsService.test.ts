import { describe, expect, it } from "vitest";
import { ConsoleEmailAdapter } from "../../../kernel/email";
import {
  ScheduledJobsService,
  computeNextRunAtIso,
  sanitizeJobErrorMessage,
} from "../application/ScheduledJobsService";
import { InMemoryAdminConsoleRepository } from "../infra/InMemoryAdminConsoleRepository";
import { InMemoryScheduledJobsRepository } from "../infra/InMemoryScheduledJobsRepository";

const ADMIN = {
  adminUserId: "99999999-9999-4999-8999-999999999999",
  email: "admin@dropnote.ch",
};

describe("ScheduledJobsService", () => {
  it("computes nextRunAt accurately for interval and daily UTC schedules", () => {
    const baseMs = Date.parse("2026-12-24T10:30:00.000Z");
    expect(
      computeNextRunAtIso(
        { enabled: false, schedule_kind: "interval_minutes", interval_minutes: 60, run_hour_utc: null },
        baseMs,
      ),
    ).toBeNull();

    expect(
      computeNextRunAtIso(
        { enabled: true, schedule_kind: "interval_minutes", interval_minutes: 60, run_hour_utc: null },
        baseMs,
      ),
    ).toBe("2026-12-24T11:30:00.000Z");

    expect(
      computeNextRunAtIso(
        { enabled: true, schedule_kind: "daily_utc", interval_minutes: 1440, run_hour_utc: 3 },
        baseMs,
      ),
    ).toBe("2026-12-25T03:00:00.000Z");
  });

  it("skips disabled jobs on tickDueJobs and sends batched unread reminders with List-Unsubscribe when enabled", async () => {
    const nowMs = Date.parse("2026-12-24T12:00:00.000Z");
    const repo = new InMemoryScheduledJobsRepository();
    const auditRepo = new InMemoryAdminConsoleRepository();
    const emailSender = new ConsoleEmailAdapter();
    const service = new ScheduledJobsService({
      repo,
      adminConsoleRepo: auditRepo,
      emailSender,
      appUrl: "https://dropnote.ch",
      unsubscribeSecret: "unit-test-secret-key-987654",
      now: () => nowMs,
    });

    repo.candidates = [
      {
        userId: "11111111-1111-4111-8111-111111111111",
        email: "one@gmail.com",
        unreadChatCount: 2,
        pendingRequestCount: 0,
      },
      {
        userId: "22222222-2222-4222-8222-222222222222",
        email: "two@gmail.com",
        unreadChatCount: 0,
        pendingRequestCount: 1,
      },
      {
        userId: "33333333-3333-4333-8333-333333333333",
        email: "three@gmail.com",
        unreadChatCount: 1,
        pendingRequestCount: 1,
      },
    ];

    const initialTick = await service.tickDueJobs();
    expect(initialTick.results.every((r) => !r.ran && r.reason === "disabled")).toBe(true);
    expect(emailSender.sentMessages).toHaveLength(0);

    // Enable with batchSize = 2
    await service.updateJob(ADMIN, {
      jobKey: "email_unread_reminders",
      enabled: true,
      scheduleKind: "interval_minutes",
      intervalMinutes: 60,
      batchSize: 2,
      inactiveDays: 7,
      cooldownDays: 7,
    });

    // Dry run must NOT send emails or stamp reminded users
    const dry = await service.runJob("email_unread_reminders", {
      dryRun: true,
      triggeredBy: ADMIN,
    });
    expect(dry.summary.eligibleCount).toBe(2);
    expect(emailSender.sentMessages).toHaveLength(0);
    expect(repo.remindedUserIds).toHaveLength(0);

    // Make job due now and run via tick
    await repo.updateConfig("email_unread_reminders", {
      nextRunAtIso: new Date(nowMs - 1_000).toISOString(),
    });
    const tick = await service.tickDueJobs();
    const reminderResult = tick.results.find((r) => r.jobKey === "email_unread_reminders");
    expect(reminderResult?.ran).toBe(true);
    expect(reminderResult?.status).toBe("ok");
    expect(reminderResult?.summary?.sent).toBe(2);
    expect(emailSender.sentMessages).toHaveLength(2);
    expect(emailSender.sentMessages[0]?.category).toBe("unread_reminder");
    expect(emailSender.sentMessages[0]?.headers?.["List-Unsubscribe"]).toContain(
      "/api/email/unsubscribe?token=",
    );
    expect(emailSender.sentMessages[0]?.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );

    // Second manual run picks up only the 3rd remaining user (deduped)
    const secondRun = await service.runJob("email_unread_reminders", {
      dryRun: false,
      triggeredBy: ADMIN,
    });
    expect(secondRun.summary.sent).toBe(1);
    expect(emailSender.sentMessages).toHaveLength(3);
  });

  it("supports db_purge dryRun and live execution", async () => {
    const repo = new InMemoryScheduledJobsRepository();
    repo.purgeResult = { deleted_chats: 4 };
    const service = new ScheduledJobsService({ repo });

    const dry = await service.runJob("db_purge", { dryRun: true });
    expect(dry.status).toBe("ok");
    expect(dry.summary.dryRun).toBe(true);
    expect(dry.summary.deleted_chats).toBe(4);
    expect(repo.purgeCalls[0]?.dryRun).toBe(true);

    const live = await service.runJob("db_purge", { dryRun: false });
    expect(live.status).toBe("ok");
    expect(live.summary.dryRun).toBe(false);
    expect(repo.purgeCalls[1]?.dryRun).toBe(false);
  });

  it("sanitizes job failure error messages to strip URIs, Bearer tokens, and truncate length", () => {
    const raw = new Error(
      `Failed connecting to postgres://app:supersecret@db.internal:5432/dropnote with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig\n${"x".repeat(400)}`,
    );
    const cleaned = sanitizeJobErrorMessage(raw);
    expect(cleaned).not.toContain("supersecret");
    expect(cleaned).not.toContain("db.internal");
    expect(cleaned).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(cleaned).not.toContain("\n");
    expect(cleaned.length).toBeLessThanOrEqual(240);
    expect(cleaned).toContain("[REDACTED_URI]");
    expect(cleaned).toContain("Bearer [REDACTED]");
  });
});
