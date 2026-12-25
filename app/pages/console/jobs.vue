<script setup lang="ts">
import { onMounted, ref } from "vue";
import type {
  ConsoleJobConfigDto,
  ConsoleJobKey,
  ConsoleJobScheduleKind,
} from "@dropnote/contracts";
import { Clock, Play, RefreshCw } from "lucide-vue-next";
import { UiButton, UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Scheduled Jobs — DropNote Console", robots: "noindex" });

interface JobDraft {
  enabled: boolean;
  scheduleKind: ConsoleJobScheduleKind;
  intervalMinutes: number;
  runHourUtc: number;
  batchSize: number;
  inactiveDays: number;
  cooldownDays: number;
}

const loading = ref(true);
const jobs = ref<ConsoleJobConfigDto[]>([]);
const drafts = ref<Record<string, JobDraft>>({});
const busyKey = ref<string | null>(null);

function syncDrafts(list: ConsoleJobConfigDto[]) {
  const next: Record<string, JobDraft> = {};
  for (const job of list) {
    next[job.jobKey] = {
      enabled: job.enabled,
      scheduleKind: job.scheduleKind,
      intervalMinutes: job.intervalMinutes,
      runHourUtc: job.runHourUtc ?? 3,
      batchSize: job.batchSize,
      inactiveDays: Number(job.params.inactiveDays ?? 7),
      cooldownDays: Number(job.params.cooldownDays ?? 7),
    };
  }
  drafts.value = next;
}

function getDraft(key: ConsoleJobKey): JobDraft {
  if (!drafts.value[key]) {
    drafts.value[key] = {
      enabled: false,
      scheduleKind: key === "db_purge" ? "daily_utc" : "interval_minutes",
      intervalMinutes: key === "db_purge" ? 1440 : 60,
      runHourUtc: 3,
      batchSize: key === "db_purge" ? 1 : 20,
      inactiveDays: 7,
      cooldownDays: 7,
    };
  }
  return drafts.value[key]!;
}

async function loadJobs() {
  loading.value = true;
  try {
    const res = await apiClient.console.listJobs();
    jobs.value = res.jobs;
    syncDrafts(res.jobs);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load scheduled jobs."));
  } finally {
    loading.value = false;
  }
}

async function saveJob(jobKey: ConsoleJobKey) {
  const d = getDraft(jobKey);
  busyKey.value = `save:${jobKey}`;
  try {
    const res = await apiClient.console.updateJob({
      jobKey,
      enabled: d.enabled,
      scheduleKind: d.scheduleKind,
      intervalMinutes: d.intervalMinutes,
      runHourUtc: d.scheduleKind === "daily_utc" ? d.runHourUtc : null,
      batchSize: d.batchSize,
      ...(jobKey === "email_unread_reminders"
        ? { inactiveDays: d.inactiveDays, cooldownDays: d.cooldownDays }
        : {}),
    });
    jobs.value = jobs.value.map((j) => (j.jobKey === jobKey ? res.job : j));
    syncDrafts(jobs.value);
    toast.success(`Saved "${res.job.label}" schedule.`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save job settings."));
  } finally {
    busyKey.value = null;
  }
}

async function runJob(jobKey: ConsoleJobKey, dryRun: boolean) {
  busyKey.value = `${dryRun ? "dry" : "run"}:${jobKey}`;
  try {
    const res = await apiClient.console.runJob({ jobKey, dryRun });
    toast.success(
      `${dryRun ? "Dry run" : "Run"} (${jobKey}): ${res.status} — ${JSON.stringify(res.summary)}`,
    );
    await loadJobs();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not run job."));
  } finally {
    busyKey.value = null;
  }
}

function formatSummary(summary: Record<string, unknown> | null): string {
  if (!summary) return "—";
  try {
    return JSON.stringify(summary);
  } catch {
    return "—";
  }
}

onMounted(() => {
  void loadJobs();
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="Scheduled Jobs"
        description="Configure schedules, batch sizes, and run dry-runs for automated maintenance and reminder digests."
      >
        <template #actions>
          <UiButton variant="secondary" size="sm" :loading="loading" @click="loadJobs">
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <ConsoleEmptyState
        v-if="!loading && jobs.length === 0"
        title="No scheduled jobs found"
        description="Apply Migration 10 to initialize job configurations."
      >
        <template #icon><Clock class="size-6" aria-hidden="true" /></template>
      </ConsoleEmptyState>

      <div v-else class="grid gap-4 lg:grid-cols-2">
        <UiCard v-for="job in jobs" :key="job.jobKey" class="space-y-4 text-xs">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="space-y-0.5">
              <div class="flex items-center gap-2">
                <h2 class="font-display text-sm font-bold text-foreground">{{ job.label }}</h2>
                <ConsoleStatusBadge :status="getDraft(job.jobKey).enabled ? 'active' : 'paused'" />
              </div>
              <p class="text-xs text-muted-foreground">{{ job.description }}</p>
            </div>
            <label class="inline-flex items-center gap-2 rounded-lg border border-border bg-secondary/60 px-2.5 py-1.5 font-medium">
              <input v-model="getDraft(job.jobKey).enabled" type="checkbox" class="accent-primary" />
              <span>Enabled</span>
            </label>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Schedule</label>
              <select
                v-model="getDraft(job.jobKey).scheduleKind"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
              >
                <option value="interval_minutes">Every N minutes</option>
                <option value="daily_utc">Daily at UTC hour</option>
              </select>
            </div>
            <div v-if="getDraft(job.jobKey).scheduleKind === 'daily_utc'" class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Run hour (UTC 0–23)</label>
              <input
                v-model.number="getDraft(job.jobKey).runHourUtc"
                type="number"
                min="0"
                max="23"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
              />
            </div>
            <div v-else class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Interval (minutes)</label>
              <input
                v-model.number="getDraft(job.jobKey).intervalMinutes"
                type="number"
                min="15"
                max="10080"
                class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
              />
            </div>
          </div>

          <div v-if="job.jobKey === 'email_unread_reminders'" class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Batch size</label>
              <input v-model.number="getDraft(job.jobKey).batchSize" type="number" min="1" max="50" class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground" />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Inactive days</label>
              <input v-model.number="getDraft(job.jobKey).inactiveDays" type="number" min="1" max="90" class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground" />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-muted-foreground">Cooldown days</label>
              <input v-model.number="getDraft(job.jobKey).cooldownDays" type="number" min="1" max="90" class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground" />
            </div>
          </div>

          <div class="space-y-0.5 rounded-xl border border-border bg-secondary/40 px-3 py-2 font-mono text-[10px] text-muted-foreground">
            <p>Last run: {{ job.lastRunAt ? timeAgo(Date.parse(job.lastRunAt)) : "Never" }} · Status: {{ job.lastStatus ?? "—" }}</p>
            <p>Next run: {{ job.nextRunAt ? new Date(job.nextRunAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : "—" }}</p>
            <p class="break-all">Summary: {{ formatSummary(job.lastSummary) }}</p>
          </div>

          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" variant="primary" :loading="busyKey === `save:${job.jobKey}`" :disabled="busyKey !== null" @click="saveJob(job.jobKey)">
              Save
            </UiButton>
            <UiButton size="sm" variant="secondary" :loading="busyKey === `dry:${job.jobKey}`" :disabled="busyKey !== null" @click="runJob(job.jobKey, true)">
              Dry Run
            </UiButton>
            <UiButton size="sm" variant="outline" :loading="busyKey === `run:${job.jobKey}`" :disabled="busyKey !== null" @click="runJob(job.jobKey, false)">
              <Play class="size-3 text-primary" aria-hidden="true" />
              <span>Run Now</span>
            </UiButton>
          </div>
        </UiCard>
      </div>
    </div>
  </ConsoleSuperAdminGuard>
</template>
