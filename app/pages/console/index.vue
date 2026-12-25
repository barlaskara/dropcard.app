<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  AirNoteDto,
  AuthPasskeySummaryDto,
  ConsoleAbuseReportItemDto,
  ConsoleAdminUserDto,
  ConsoleAuditLogDto,
  ConsoleEmailTemplateItemDto,
  ConsoleEmailTemplateKey,
  ConsoleHostOrgItemDto,
  ConsoleJobConfigDto,
  ConsoleJobKey,
  ConsoleJobScheduleKind,
  ConsoleOverviewOutput,
  ConsoleSendEmailTemplateKey,
  ConsoleSpaceItemDto,
  HostBusinessTypeDto,
  SpaceFeedPostDto,
} from "@dropnote/contracts";
import {
  Building2,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { isWebAuthnPasskeySupported } from "~/adapters/web/authClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";
import BaseModal from "~/components/BaseModal.vue";
import PasskeyListManager from "~/components/auth/PasskeyListManager.vue";
import VenueLocationPicker from "~/components/location/VenueLocationPicker.vue";
import { formatCoordsShort } from "~/features/location/geo";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({
  layout: "minimal",
});

useSeoMeta({
  title: "Admin Console — DropNote",
  robots: "noindex",
});

const loading = ref(true);
const admin = ref<ConsoleAdminUserDto | null>(null);
const overview = ref<ConsoleOverviewOutput | null>(null);
const tab = ref<"hosts" | "open" | "airnotes" | "safety" | "jobs">("hosts");

const hosts = ref<ConsoleHostOrgItemDto[]>([]);
const spaces = ref<ConsoleSpaceItemDto[]>([]);
const openPosts = ref<SpaceFeedPostDto[]>([]);
const airNotes = ref<AirNoteDto[]>([]);
const reports = ref<ConsoleAbuseReportItemDto[]>([]);
const auditLogs = ref<ConsoleAuditLogDto[]>([]);
const jobs = ref<ConsoleJobConfigDto[]>([]);
const emailTemplates = ref<ConsoleEmailTemplateItemDto[]>([]);
const selectedTemplateKey = ref<ConsoleEmailTemplateKey>("otp_login");
const templateSubject = ref("");
const templateEyebrow = ref("");
const templateHeading = ref("");
const templateBodyText = ref("");
const templateFooterNote = ref("");
const templatePreviewSubject = ref("");
const templatePreviewHtml = ref("");
const templateBusy = ref(false);

const selectedTemplate = computed(() =>
  emailTemplates.value.find((t) => t.key === selectedTemplateKey.value) ?? null,
);

function selectTemplate(key: ConsoleEmailTemplateKey) {
  selectedTemplateKey.value = key;
  const tpl = emailTemplates.value.find((t) => t.key === key);
  if (!tpl) return;
  templateSubject.value = tpl.subject;
  templateEyebrow.value = tpl.eyebrow;
  templateHeading.value = tpl.heading;
  templateBodyText.value = tpl.bodyText;
  templateFooterNote.value = tpl.footerNote ?? "";
  templatePreviewSubject.value = tpl.previewSubject;
  templatePreviewHtml.value = tpl.previewHtml;
}

function syncTemplatesList(list: ConsoleEmailTemplateItemDto[]) {
  emailTemplates.value = list;
  const exists = list.some((t) => t.key === selectedTemplateKey.value);
  const targetKey = exists ? selectedTemplateKey.value : list[0]?.key;
  if (targetKey) {
    selectTemplate(targetKey);
  }
}

async function previewSelectedTemplate() {
  if (templateBusy.value) return;
  templateBusy.value = true;
  try {
    const res = await apiClient.console.previewEmailTemplate({
      key: selectedTemplateKey.value,
      subject: templateSubject.value,
      eyebrow: templateEyebrow.value,
      heading: templateHeading.value,
      bodyText: templateBodyText.value,
      footerNote: templateFooterNote.value.trim() || null,
    });
    templatePreviewSubject.value = res.subject;
    templatePreviewHtml.value = res.html;
    toast.success("Preview updated.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Template preview failed."));
  } finally {
    templateBusy.value = false;
  }
}

async function saveSelectedTemplate() {
  if (templateBusy.value) return;
  templateBusy.value = true;
  try {
    const res = await apiClient.console.updateEmailTemplate({
      key: selectedTemplateKey.value,
      subject: templateSubject.value,
      eyebrow: templateEyebrow.value,
      heading: templateHeading.value,
      bodyText: templateBodyText.value,
      footerNote: templateFooterNote.value.trim() || null,
    });
    emailTemplates.value = emailTemplates.value.map((t) =>
      t.key === res.template.key ? res.template : t,
    );
    selectTemplate(res.template.key);
    toast.success(`Saved "${res.template.label}" template.`);
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save email template."));
  } finally {
    templateBusy.value = false;
  }
}

async function resetSelectedTemplate() {
  if (templateBusy.value) return;
  templateBusy.value = true;
  try {
    const res = await apiClient.console.resetEmailTemplate({
      key: selectedTemplateKey.value,
    });
    emailTemplates.value = emailTemplates.value.map((t) =>
      t.key === res.template.key ? res.template : t,
    );
    selectTemplate(res.template.key);
    toast.success(`Reset "${res.template.label}" to built-in default.`);
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not reset email template."));
  } finally {
    templateBusy.value = false;
  }
}

interface JobDraft {
  enabled: boolean;
  scheduleKind: ConsoleJobScheduleKind;
  intervalMinutes: number;
  runHourUtc: number;
  batchSize: number;
  inactiveDays: number;
  cooldownDays: number;
}
const jobDrafts = ref<Record<string, JobDraft>>({});
const jobBusyKey = ref<string | null>(null);

// On-demand email composer state
const emailTargetType = ref<"user" | "host_org">("user");
const emailTargetId = ref("");
const emailTemplateKey = ref<ConsoleSendEmailTemplateKey>("admin_notice");
const emailSubject = ref("");
const emailMessage = ref("");
const emailReason = ref("");
const emailSending = ref(false);

function syncJobDrafts(list: ConsoleJobConfigDto[]) {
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
  jobDrafts.value = next;
}

function getJobDraft(jobKey: ConsoleJobKey): JobDraft {
  if (!jobDrafts.value[jobKey]) {
    jobDrafts.value[jobKey] = {
      enabled: false,
      scheduleKind: jobKey === "db_purge" ? "daily_utc" : "interval_minutes",
      intervalMinutes: jobKey === "db_purge" ? 1440 : 60,
      runHourUtc: 3,
      batchSize: jobKey === "db_purge" ? 1 : 20,
      inactiveDays: 7,
      cooldownDays: 7,
    };
  }
  return jobDrafts.value[jobKey]!;
}

function openEmailComposer(input: {
  targetType: "user" | "host_org";
  targetId: string;
  templateKey?: ConsoleSendEmailTemplateKey;
  subject?: string;
}) {
  emailTargetType.value = input.targetType;
  emailTargetId.value = input.targetId;
  emailTemplateKey.value =
    input.templateKey ?? (input.targetType === "host_org" ? "host_followup" : "admin_notice");
  emailSubject.value = input.subject ?? "";
  emailMessage.value = "";
  emailReason.value = "";
  tab.value = "jobs";
}

async function saveJobConfig(jobKey: ConsoleJobKey) {
  const draft = getJobDraft(jobKey);
  jobBusyKey.value = `save:${jobKey}`;
  try {
    const res = await apiClient.console.updateJob({
      jobKey,
      enabled: draft.enabled,
      scheduleKind: draft.scheduleKind,
      intervalMinutes: draft.intervalMinutes,
      runHourUtc: draft.scheduleKind === "daily_utc" ? draft.runHourUtc : null,
      batchSize: draft.batchSize,
      ...(jobKey === "email_unread_reminders"
        ? { inactiveDays: draft.inactiveDays, cooldownDays: draft.cooldownDays }
        : {}),
    });
    jobs.value = jobs.value.map((j) => (j.jobKey === jobKey ? res.job : j));
    syncJobDrafts(jobs.value);
    toast.success(`Saved "${res.job.label}" schedule.`);
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not save job settings."));
  } finally {
    jobBusyKey.value = null;
  }
}

async function triggerJob(jobKey: ConsoleJobKey, dryRun: boolean) {
  jobBusyKey.value = `${dryRun ? "dry" : "run"}:${jobKey}`;
  try {
    const res = await apiClient.console.runJob({ jobKey, dryRun });
    toast.success(
      `${dryRun ? "Dry run" : "Run"} (${jobKey}): ${res.status} — ${JSON.stringify(res.summary)}`,
    );
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not run job."));
  } finally {
    jobBusyKey.value = null;
  }
}

async function submitAdminEmail() {
  if (emailSending.value) return;
  if (!emailTargetId.value.trim() || emailMessage.value.trim().length < 5) {
    toast.error("Provide a valid target UUID and a message (at least 5 characters).");
    return;
  }
  emailSending.value = true;
  try {
    const res = await apiClient.console.sendEmail({
      targetType: emailTemplateKey.value === "host_followup" ? "host_org" : emailTargetType.value,
      targetId: emailTargetId.value.trim(),
      templateKey: emailTemplateKey.value,
      subject: emailSubject.value.trim() || undefined,
      message: emailMessage.value.trim(),
      reason: emailReason.value.trim() || undefined,
    });
    toast.success(
      res.messageId ? `Email sent (${res.messageId.slice(0, 18)}…)` : "Email sent.",
    );
    emailMessage.value = "";
    emailReason.value = "";
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send email."));
  } finally {
    emailSending.value = false;
  }
}

function formatSummaryJson(summary: Record<string, unknown> | null): string {
  if (!summary) return "—";
  try {
    return JSON.stringify(summary);
  } catch {
    return "—";
  }
}

// Venues tab view & editing state
const venuesSubTab = ref<"orgs" | "spaces">("orgs");
const filterOrgId = ref<string | null>(null);
const spaceSearch = ref("");
const editingSpaceId = ref<string | null>(null);
const editSpaceName = ref("");
const editSpaceCategory = ref<HostBusinessTypeDto>("cafe");
const editSpaceDesc = ref("");
const editSpaceLat = ref<number | null>(null);
const editSpaceLng = ref<number | null>(null);
const editSpaceRadiusM = ref<number>(300);
const editSpaceTtlMin = ref<number>(180);
const editSpaceActive = ref(true);
const editSpaceDiscoverable = ref(true);
const editSpacePreapproval = ref(false);
const editSpaceFeedPaused = ref(false);
const editSpaceReason = ref("");
const savingSpaceEdit = ref(false);

const BUSINESS_TYPES: Array<{ id: HostBusinessTypeDto; label: string }> = [
  { id: "cafe", label: "Café" },
  { id: "bar", label: "Bar / Lounge" },
  { id: "university", label: "University / Campus" },
  { id: "festival", label: "Festival / Event" },
  { id: "coworking", label: "Coworking" },
  { id: "library", label: "Library" },
  { id: "event", label: "Event" },
  { id: "other", label: "Other" },
];

function asHostBusinessType(raw: string | null | undefined): HostBusinessTypeDto {
  return BUSINESS_TYPES.some((t) => t.id === raw) ? (raw as HostBusinessTypeDto) : "cafe";
}

const filteredSpaces = computed(() => {
  const q = spaceSearch.value.trim().toLowerCase();
  return spaces.value.filter((sp) => {
    if (filterOrgId.value && sp.hostOrgId !== filterOrgId.value) return false;
    if (
      q &&
      !sp.name.toLowerCase().includes(q) &&
      !sp.id.toLowerCase().includes(q) &&
      !(sp.hostBusinessName ?? "").toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
});

function showSpacesForOrg(orgId: string) {
  filterOrgId.value = orgId;
  venuesSubTab.value = "spaces";
}

function startEditSpace(sp: ConsoleSpaceItemDto) {
  const targetId = sp.dbId ?? sp.id;
  if (editingSpaceId.value === targetId) {
    editingSpaceId.value = null;
    return;
  }
  editingSpaceId.value = targetId;
  editSpaceName.value = sp.name;
  editSpaceCategory.value = asHostBusinessType(sp.category);
  editSpaceDesc.value = sp.blurb;
  editSpaceLat.value = sp.lat ?? null;
  editSpaceLng.value = sp.lng ?? null;
  editSpaceRadiusM.value = sp.radiusM ?? 300;
  editSpaceTtlMin.value = sp.checkinTtlMinutes ?? 180;
  editSpaceActive.value = sp.active;
  editSpaceDiscoverable.value = sp.discoverableOnMap !== false;
  editSpacePreapproval.value = Boolean(sp.requirePreapproval);
  editSpaceFeedPaused.value = Boolean(sp.feedPaused);
  editSpaceReason.value = "";
}

async function saveSpaceEdit() {
  if (!editingSpaceId.value || savingSpaceEdit.value) return;
  savingSpaceEdit.value = true;
  try {
    const res = await apiClient.console.updateSpace({
      spaceId: editingSpaceId.value,
      name: editSpaceName.value.trim(),
      category: editSpaceCategory.value,
      description: editSpaceDesc.value.trim(),
      lat: editSpaceLat.value,
      lng: editSpaceLng.value,
      radiusM: editSpaceRadiusM.value,
      checkinTtlMinutes: editSpaceTtlMin.value,
      active: editSpaceActive.value,
      discoverableOnMap: editSpaceDiscoverable.value,
      requirePreapproval: editSpacePreapproval.value,
      feedPaused: editSpaceFeedPaused.value,
      reason: editSpaceReason.value.trim() || undefined,
    });
    spaces.value = spaces.value.map((s) =>
      (s.dbId ?? s.id) === (res.space.dbId ?? res.space.id) ? res.space : s,
    );
    editingSpaceId.value = null;
    toast.success(`Updated venue "${res.space.name}".`);
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update venue Space."));
  } finally {
    savingSpaceEdit.value = false;
  }
}

async function refreshAll() {
  loading.value = true;
  try {
    const sess = await apiClient.console.session();
    if (!sess.authenticated || !sess.admin) {
      await navigateTo("/console/auth", { replace: true });
      return;
    }
    admin.value = sess.admin;

    const isSuperAdmin = admin.value.role === "super_admin";
    const [ov, h, sp, o, a, r, l, j, tpls] = await Promise.all([
      apiClient.console.overview(),
      apiClient.console.listHosts({}),
      apiClient.console.listSpaces({}),
      apiClient.console.listOpenFeed(),
      apiClient.console.listAirNotes(),
      apiClient.console.listSafetyReports(),
      isSuperAdmin ? apiClient.console.listAuditLogs() : Promise.resolve({ logs: [] }),
      isSuperAdmin ? apiClient.console.listJobs() : Promise.resolve({ jobs: [] }),
      isSuperAdmin
        ? apiClient.console.listEmailTemplates()
        : Promise.resolve({ templates: [] }),
    ]);
    overview.value = ov;
    hosts.value = h.organizations;
    spaces.value = sp.spaces;
    openPosts.value = o.posts;
    airNotes.value = a.notes;
    reports.value = r.reports;
    auditLogs.value = l.logs;
    jobs.value = j.jobs;
    syncJobDrafts(j.jobs);
    syncTemplatesList(tpls.templates);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load Admin Console."));
  } finally {
    loading.value = false;
  }
}

async function reviewHost(orgId: string, action: "verify" | "unverify" | "suspend") {
  try {
    await apiClient.console.reviewHost({ orgId, action });
    toast.success(`Host status updated (${action}).`);
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not review host."));
  }
}

async function moderateOpenPost(targetId: string, action: "hide_post" | "delete_post" | "mute_author") {
  try {
    await apiClient.console.moderateOpenFeed({ targetId, action });
    toast.success("Open Space post moderated.");
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Moderation failed."));
  }
}

async function moderateAirNote(targetId: string, action: "hide_note" | "delete_note") {
  try {
    await apiClient.console.moderateAirNote({ targetId, action });
    toast.success("AirNote moderated.");
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "AirNote moderation failed."));
  }
}

async function toggleUserBan(userId: string, action: "suspend" | "unban") {
  try {
    await apiClient.console.setUserBan({
      userId,
      action,
      reason: `Console moderation: ${action}`,
    });
    toast.success(action === "suspend" ? "User suspended." : "User unbanned.");
    await refreshAll();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Ban action failed."));
  }
}

const consolePasskeysOpen = ref(false);
const consolePasskeys = ref<AuthPasskeySummaryDto[]>([]);
const consolePasskeysLoading = ref(false);
const consolePasskeyBusy = ref(false);
const consolePasskeyError = ref<string | null>(null);
const consolePasskeySupported = ref(false);

async function loadConsolePasskeys() {
  consolePasskeysLoading.value = true;
  consolePasskeyError.value = null;
  try {
    const res = await consoleAuthClient.listPasskeys();
    if (res.error) throw new Error(res.error.message);
    consolePasskeys.value = res.data ?? [];
    if (admin.value) {
      admin.value = {
        ...admin.value,
        hasPasskey: consolePasskeys.value.length > 0,
        passkeyCount: consolePasskeys.value.length,
      };
    }
  } catch (e) {
    consolePasskeyError.value = sanitizeErrorMessage(e, "Could not load Console Passkeys.");
  } finally {
    consolePasskeysLoading.value = false;
  }
}

async function openPasskeysModal() {
  consolePasskeySupported.value = isWebAuthnPasskeySupported();
  consolePasskeysOpen.value = true;
  await loadConsolePasskeys();
}

async function enrollPasskey() {
  if (consolePasskeyBusy.value) return;
  consolePasskeyBusy.value = true;
  consolePasskeyError.value = null;
  try {
    const res = await consoleAuthClient.addPasskey();
    if (res.error) throw new Error(res.error.message);
    toast.success("Console Passkey added.");
    await loadConsolePasskeys();
  } catch (e) {
    consolePasskeyError.value = sanitizeErrorMessage(e, "Could not enroll Console Passkey.");
  } finally {
    consolePasskeyBusy.value = false;
  }
}

async function renameConsolePasskey(id: string, name: string) {
  if (consolePasskeyBusy.value) return;
  consolePasskeyBusy.value = true;
  consolePasskeyError.value = null;
  try {
    const res = await consoleAuthClient.updatePasskey(id, name);
    if (res.error) throw new Error(res.error.message);
    const savedName = res.data?.passkey?.name ?? name;
    consolePasskeys.value = consolePasskeys.value.map((p) =>
      p.id === id ? { ...p, name: savedName } : p,
    );
    toast.success("Console Passkey renamed.");
  } catch (e) {
    consolePasskeyError.value = sanitizeErrorMessage(e, "Could not rename Console Passkey.");
  } finally {
    consolePasskeyBusy.value = false;
  }
}

async function deleteConsolePasskey(id: string) {
  if (consolePasskeyBusy.value) return;
  consolePasskeyBusy.value = true;
  consolePasskeyError.value = null;
  try {
    const res = await consoleAuthClient.deletePasskey(id);
    if (res.error) throw new Error(res.error.message);
    consolePasskeys.value = consolePasskeys.value.filter((p) => p.id !== id);
    if (admin.value) {
      admin.value = {
        ...admin.value,
        hasPasskey: consolePasskeys.value.length > 0,
        passkeyCount: consolePasskeys.value.length,
      };
    }
    toast.success("Console Passkey removed.");
  } catch (e) {
    consolePasskeyError.value = sanitizeErrorMessage(e, "Could not remove Console Passkey.");
  } finally {
    consolePasskeyBusy.value = false;
  }
}

async function signOutConsole() {
  await consoleAuthClient.signOut();
  await navigateTo("/console/auth", { replace: true });
}

onMounted(() => {
  void refreshAll();
});
</script>

<template>
  <main class="mx-auto max-w-5xl px-4 py-6 sm:px-6">
    <div v-if="loading && !admin" class="surface-card flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Verifying Console Admin session…</span>
    </div>

    <div v-else class="space-y-5">
      <header class="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div class="space-y-1">
          <p class="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.2em] text-primary">
            <ShieldAlert class="size-3.5" aria-hidden="true" />
            <span>DropNote Admin Console</span>
          </p>
          <h1 class="font-display text-xl font-bold text-foreground">{{ admin?.email }}</h1>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold"
            @click="openPasskeysModal"
          >
            <Fingerprint class="size-3.5 text-primary" aria-hidden="true" />
            <span>Passkeys ({{ admin?.passkeyCount ?? 0 }})</span>
          </button>
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold"
            @click="refreshAll"
          >
            <RefreshCw :class="cn('size-3.5', loading && 'animate-spin')" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-muted-foreground hover:text-foreground"
            @click="signOutConsole"
          >
            <LogOut class="size-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <!-- Overview Counters -->
      <section v-if="overview" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="surface-card p-3.5">
          <p class="text-[11px] font-medium text-muted-foreground">Venues (Unverified / Total)</p>
          <p class="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
            {{ overview.unverifiedHostOrgs }} / {{ overview.totalHostOrgs }}
          </p>
        </div>
        <div class="surface-card p-3.5">
          <p class="text-[11px] font-medium text-muted-foreground">Open Space Posts</p>
          <p class="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
            {{ overview.openFeedPostsCount }}
          </p>
        </div>
        <div class="surface-card p-3.5">
          <p class="text-[11px] font-medium text-muted-foreground">Public AirNotes</p>
          <p class="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
            {{ overview.publicAirNotesCount }}
          </p>
        </div>
        <div class="surface-card p-3.5">
          <p class="text-[11px] font-medium text-muted-foreground">Reports / Banned Users</p>
          <p class="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
            {{ overview.recentReportsCount }} / {{ overview.suspendedConsumerUsersCount }}
          </p>
        </div>
      </section>

      <!-- Console Tabs -->
      <nav class="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-secondary p-1 text-xs font-semibold sm:grid-cols-5">
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'hosts' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'hosts'"
        >
          <Building2 class="size-3.5 text-primary" aria-hidden="true" />
          <span>Venues ({{ hosts.length }} / {{ spaces.length }})</span>
        </button>
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'open' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'open'"
        >
          <MessageSquare class="size-3.5 text-primary" aria-hidden="true" />
          <span>Open Space ({{ openPosts.length }})</span>
        </button>
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'airnotes' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'airnotes'"
        >
          <MapPin class="size-3.5 text-primary" aria-hidden="true" />
          <span>AirNotes ({{ airNotes.length }})</span>
        </button>
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'safety' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'safety'"
        >
          <ShieldAlert class="size-3.5 text-primary" aria-hidden="true" />
          <span>Safety &amp; Audit</span>
        </button>
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'jobs' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'jobs'"
        >
          <Clock class="size-3.5 text-primary" aria-hidden="true" />
          <span>Jobs &amp; Email</span>
        </button>
      </nav>

      <!-- TAB 1: Venues / Hosts & Spaces -->
      <section v-if="tab === 'hosts'" class="space-y-3">
        <div class="inline-flex rounded-xl border border-border bg-secondary p-1 text-xs font-semibold">
          <button
            type="button"
            :class="cn('min-h-8 rounded-lg px-3', venuesSubTab === 'orgs' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
            @click="venuesSubTab = 'orgs'"
          >
            Host Organizations ({{ hosts.length }})
          </button>
          <button
            type="button"
            :class="cn('min-h-8 rounded-lg px-3', venuesSubTab === 'spaces' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
            @click="venuesSubTab = 'spaces'"
          >
            Venue Spaces ({{ spaces.length }})
          </button>
        </div>

        <template v-if="venuesSubTab === 'orgs'">
          <div v-if="hosts.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
            No B2B Host organizations registered yet.
          </div>
          <article
            v-for="org in hosts"
            :key="org.id"
            class="surface-card flex flex-wrap items-start justify-between gap-3 p-4 text-xs"
          >
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-display text-sm font-bold text-foreground">{{ org.businessName }}</span>
                <span class="rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[10px] uppercase">
                  {{ org.verificationStatus }}
                </span>
                <span class="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary uppercase">
                  {{ org.planTier }}
                </span>
              </div>
              <p class="text-muted-foreground">
                {{ org.ownerEmail }} · {{ org.city || "No city" }}, {{ org.country }} ·
                <button
                  type="button"
                  class="font-semibold text-primary underline-offset-2 hover:underline"
                  @click="showSpacesForOrg(org.id)"
                >
                  {{ org.spacesCount }} spaces
                </button>
                <span v-if="org.taxOrRegId"> · ID: {{ org.taxOrRegId }}</span>
              </p>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <button
                v-if="org.verificationStatus !== 'verified'"
                type="button"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 font-semibold text-white"
                @click="reviewHost(org.id, 'verify')"
              >
                <ShieldCheck class="size-3" aria-hidden="true" />
                Verify Venue
              </button>
              <button
                v-if="org.verificationStatus === 'verified'"
                type="button"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 font-semibold"
                @click="reviewHost(org.id, 'unverify')"
              >
                Remove Badge
              </button>
              <button
                v-if="org.verificationStatus !== 'suspended'"
                type="button"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 font-semibold text-destructive"
                @click="reviewHost(org.id, 'suspend')"
              >
                Suspend
              </button>
              <button
                type="button"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 font-semibold text-foreground"
                @click="openEmailComposer({ targetType: 'host_org', targetId: org.id, templateKey: 'host_followup', subject: `Regarding ${org.businessName}` })"
              >
                <Mail class="size-3 text-primary" aria-hidden="true" />
                Email
              </button>
            </div>
          </article>
        </template>

        <template v-else>
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex min-w-[220px] flex-1 items-center">
              <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
              <input
                v-model="spaceSearch"
                type="text"
                placeholder="Search venue name, slug, or business…"
                class="min-h-9 w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs outline-none focus-visible:border-ring"
              />
            </div>
            <button
              v-if="filterOrgId"
              type="button"
              class="inline-flex min-h-9 items-center gap-1 rounded-xl border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary"
              @click="filterOrgId = null"
            >
              Clear org filter · Show all
            </button>
          </div>

          <div v-if="filteredSpaces.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
            No venue Spaces match the current filter.
          </div>

          <article
            v-for="sp in filteredSpaces"
            :key="sp.dbId ?? sp.id"
            class="surface-card space-y-3 p-4 text-xs"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-display text-sm font-bold text-foreground">{{ sp.name }}</span>
                  <span class="rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px]">
                    /join/{{ sp.id }}
                  </span>
                  <span class="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                    {{ sp.category }}
                  </span>
                  <span
                    :class="
                      cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                        sp.active
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-secondary text-muted-foreground',
                      )
                    "
                  >
                    {{ sp.active ? `${sp.liveVisitors ?? 0} live` : "Paused" }}
                  </span>
                  <span
                    :class="
                      sp.discoverableOnMap !== false
                        ? 'text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold'
                        : 'text-muted-foreground text-[10px]'
                    "
                  >
                    {{ sp.discoverableOnMap !== false ? "On Nearby Map" : "Hidden from Map" }}
                  </span>
                </div>
                <p class="text-muted-foreground">{{ sp.blurb }}</p>
                <div class="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  <span class="font-semibold text-foreground">
                    {{ sp.hostBusinessName ? `${sp.hostBusinessName} (${sp.hostVerificationStatus ?? "unverified"})` : "Casual Host" }}
                  </span>
                  <span>·</span>
                  <span class="font-mono tabular-nums">Geofence {{ sp.radiusM ?? 300 }}m</span>
                  <span>·</span>
                  <span v-if="sp.lat != null && sp.lng != null" class="font-mono tabular-nums">
                    {{ formatCoordsShort(sp.lat, sp.lng) }}
                  </span>
                  <span v-else class="font-semibold text-amber-600 dark:text-amber-400">
                    No location set
                  </span>
                </div>
              </div>

              <button
                type="button"
                :class="
                  cn(
                    'inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 font-semibold',
                    editingSpaceId === (sp.dbId ?? sp.id)
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-secondary',
                  )
                "
                @click="startEditSpace(sp)"
              >
                <Pencil class="size-3" aria-hidden="true" />
                {{ editingSpaceId === (sp.dbId ?? sp.id) ? "Close Edit" : "Edit Venue" }}
              </button>
            </div>

            <!-- Console Inline Venue Editor -->
            <form
              v-if="editingSpaceId === (sp.dbId ?? sp.id)"
              class="space-y-3 rounded-xl border border-primary/30 bg-secondary/20 p-3.5"
              @submit.prevent="saveSpaceEdit"
            >
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Venue display name</label>
                  <input
                    v-model="editSpaceName"
                    required
                    maxlength="60"
                    class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                  />
                </div>
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Category</label>
                  <select v-model="editSpaceCategory" class="min-h-9 w-full rounded-xl border border-border bg-background px-3">
                    <option v-for="t in BUSINESS_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option>
                  </select>
                </div>
              </div>

              <div class="space-y-1">
                <label class="font-semibold text-foreground">Description (text-only)</label>
                <input
                  v-model="editSpaceDesc"
                  required
                  maxlength="200"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                />
              </div>

              <VenueLocationPicker
                v-model:lat="editSpaceLat"
                v-model:lng="editSpaceLng"
                :radius-m="editSpaceRadiusM"
                :venue-label="editSpaceName || sp.name"
              />

              <div class="grid gap-3 sm:grid-cols-3">
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Geofence (m)</label>
                  <input v-model.number="editSpaceRadiusM" type="number" min="25" max="5000" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
                </div>
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Check-in TTL (min)</label>
                  <input v-model.number="editSpaceTtlMin" type="number" min="15" max="1440" class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono" />
                </div>
                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Audit reason (optional)</label>
                  <input v-model="editSpaceReason" maxlength="200" placeholder="e.g. Verified entrance pin" class="min-h-9 w-full rounded-xl border border-border bg-background px-3" />
                </div>
              </div>

              <div class="flex flex-wrap gap-4">
                <label class="inline-flex items-center gap-2">
                  <input v-model="editSpaceActive" type="checkbox" class="accent-primary" />
                  <span>Active</span>
                </label>
                <label class="inline-flex items-center gap-2">
                  <input v-model="editSpaceDiscoverable" type="checkbox" class="accent-primary" />
                  <span>Discoverable on Nearby Map</span>
                </label>
                <label class="inline-flex items-center gap-2">
                  <input v-model="editSpacePreapproval" type="checkbox" class="accent-primary" />
                  <span>Require pre-approval</span>
                </label>
                <label class="inline-flex items-center gap-2">
                  <input v-model="editSpaceFeedPaused" type="checkbox" class="accent-primary" />
                  <span>Feed paused</span>
                </label>
              </div>

              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  class="min-h-9 rounded-xl border border-border bg-background px-3 font-semibold"
                  @click="editingSpaceId = null"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  :disabled="savingSpaceEdit"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
                >
                  <Loader2 v-if="savingSpaceEdit" class="size-3.5 animate-spin" aria-hidden="true" />
                  <span>Save &amp; Audit</span>
                </button>
              </div>
            </form>
          </article>
        </template>
      </section>

      <!-- TAB 2: Open Space Feed -->
      <section v-else-if="tab === 'open'" class="space-y-3">
        <div v-if="openPosts.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
          No Open Space posts to moderate right now.
        </div>
        <article
          v-for="p in openPosts"
          :key="p.id"
          class="surface-card flex flex-wrap items-start justify-between gap-3 p-4 text-xs"
        >
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-2 text-[11px]">
              <span class="font-bold text-foreground">{{ p.authorDisplayHint }}</span>
              <span class="rounded bg-secondary px-1.5 py-0.5 uppercase">{{ p.status }}</span>
              <span class="text-muted-foreground">{{ timeAgo(p.createdAt) }}</span>
            </div>
            <p class="text-sm text-foreground">{{ p.body }}</p>
          </div>
          <div class="flex gap-1.5">
            <button
              type="button"
              class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2.5 font-semibold"
              @click="moderateOpenPost(p.id, 'hide_post')"
            >
              <EyeOff class="size-3" aria-hidden="true" />
              Hide
            </button>
            <button
              type="button"
              class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2.5 font-semibold text-destructive"
              @click="moderateOpenPost(p.id, 'delete_post')"
            >
              <Trash2 class="size-3" aria-hidden="true" />
              Delete
            </button>
          </div>
        </article>
      </section>

      <!-- TAB 3: Public AirNotes -->
      <section v-else-if="tab === 'airnotes'" class="space-y-3">
        <div v-if="airNotes.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
          No active public AirNotes right now.
        </div>
        <article
          v-for="n in airNotes"
          :key="n.id"
          class="surface-card flex flex-wrap items-start justify-between gap-3 p-4 text-xs"
        >
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-2 text-[11px]">
              <span class="font-bold text-foreground">{{ n.authorDisplayHint }}</span>
              <span v-if="n.placeLabel" class="text-primary">{{ n.placeLabel }}</span>
              <span class="rounded bg-secondary px-1.5 py-0.5 uppercase">{{ n.status }}</span>
              <span class="font-mono text-muted-foreground">{{ n.radiusM }}m</span>
            </div>
            <p class="text-sm text-foreground">{{ n.body }}</p>
          </div>
          <div class="flex gap-1.5">
            <button
              type="button"
              class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2.5 font-semibold"
              @click="moderateAirNote(n.id, 'hide_note')"
            >
              <EyeOff class="size-3" aria-hidden="true" />
              Hide
            </button>
            <button
              type="button"
              class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2.5 font-semibold text-destructive"
              @click="moderateAirNote(n.id, 'delete_note')"
            >
              <Trash2 class="size-3" aria-hidden="true" />
              Delete
            </button>
          </div>
        </article>
      </section>

      <!-- TAB 4: Safety Reports & Audit Log -->
      <section v-else-if="tab === 'safety'" class="grid gap-4 lg:grid-cols-2">
        <div class="space-y-3">
          <h2 class="font-display text-sm font-bold text-foreground">Abuse Reports</h2>
          <div v-if="reports.length === 0" class="surface-card p-5 text-xs text-muted-foreground">
            No abuse reports submitted.
          </div>
          <article
            v-for="rep in reports"
            :key="rep.id"
            class="surface-card space-y-2 p-3.5 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-foreground uppercase">{{ rep.targetKind }} · {{ rep.reason }}</span>
              <span class="text-muted-foreground">{{ timeAgo(rep.createdAt) }}</span>
            </div>
            <p v-if="rep.note" class="text-muted-foreground">{{ rep.note }}</p>
            <div v-if="rep.reportedUserId" class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
              <span class="font-mono text-[10px] text-muted-foreground">
                Strikes: {{ rep.reportedUserStrikeCount }} · {{ rep.reportedUserBannedAt ? "SUSPENDED" : "Active" }}
              </span>
              <div class="flex gap-1.5">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[10px] font-semibold"
                  @click="openEmailComposer({ targetType: 'user', targetId: rep.reportedUserId, templateKey: 'enforcement_notice' })"
                >
                  <Mail class="size-2.5 text-primary" aria-hidden="true" />
                  Email
                </button>
                <button
                  v-if="!rep.reportedUserBannedAt"
                  type="button"
                  class="rounded bg-destructive px-2 py-1 text-[10px] font-bold text-white"
                  @click="toggleUserBan(rep.reportedUserId, 'suspend')"
                >
                  Suspend Account
                </button>
                <button
                  v-else
                  type="button"
                  class="rounded border border-border px-2 py-1 text-[10px] font-semibold"
                  @click="toggleUserBan(rep.reportedUserId, 'unban')"
                >
                  Unban
                </button>
              </div>
            </div>
          </article>
        </div>

        <div class="space-y-3">
          <h2 class="font-display text-sm font-bold text-foreground">Admin Audit Log</h2>
          <div v-if="auditLogs.length === 0" class="surface-card p-5 text-xs text-muted-foreground">
            No console moderation actions logged yet.
          </div>
          <article
            v-for="log in auditLogs"
            :key="log.id"
            class="surface-card space-y-1 p-3 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono font-bold text-primary">{{ log.action }}</span>
              <span class="text-[10px] text-muted-foreground">{{ timeAgo(log.createdAt) }}</span>
            </div>
            <p class="text-[11px] text-muted-foreground">
              By {{ log.adminEmail }} · {{ log.targetType }} {{ log.targetId.slice(0, 8) }}
            </p>
          </article>
        </div>
      </section>

      <!-- TAB 5: Scheduled Jobs & On-Demand Email -->
      <section v-else class="grid gap-4 lg:grid-cols-2">
        <div class="space-y-3">
          <h2 class="font-display text-sm font-bold text-foreground">Scheduled Background Jobs</h2>
          <div v-if="jobs.length === 0" class="surface-card p-5 text-xs text-muted-foreground">
            No scheduled jobs found. Apply Migration 10 to initialize job configs.
          </div>
          <article
            v-for="job in jobs"
            :key="job.jobKey"
            class="surface-card space-y-3 p-4 text-xs"
          >
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="space-y-0.5">
                <h3 class="font-display text-sm font-bold text-foreground">{{ job.label }}</h3>
                <p class="text-[11px] text-muted-foreground">{{ job.description }}</p>
              </div>
              <label class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1 font-semibold">
                <input v-model="getJobDraft(job.jobKey).enabled" type="checkbox" class="accent-primary" />
                <span>{{ getJobDraft(job.jobKey).enabled ? "Enabled" : "Paused" }}</span>
              </label>
            </div>

            <div class="grid gap-2 sm:grid-cols-2">
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Schedule</label>
                <select
                  v-model="getJobDraft(job.jobKey).scheduleKind"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5"
                >
                  <option value="interval_minutes">Every N minutes</option>
                  <option value="daily_utc">Daily at UTC hour</option>
                </select>
              </div>
              <div v-if="getJobDraft(job.jobKey).scheduleKind === 'daily_utc'" class="space-y-1">
                <label class="font-semibold text-foreground">Run hour (UTC 0–23)</label>
                <input
                  v-model.number="getJobDraft(job.jobKey).runHourUtc"
                  type="number"
                  min="0"
                  max="23"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                />
              </div>
              <div v-else class="space-y-1">
                <label class="font-semibold text-foreground">Interval (minutes)</label>
                <input
                  v-model.number="getJobDraft(job.jobKey).intervalMinutes"
                  type="number"
                  min="15"
                  max="10080"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                />
              </div>
            </div>

            <div v-if="job.jobKey === 'email_unread_reminders'" class="grid gap-2 sm:grid-cols-3">
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Batch size (1–50)</label>
                <input
                  v-model.number="getJobDraft(job.jobKey).batchSize"
                  type="number"
                  min="1"
                  max="50"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                />
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Inactive days</label>
                <input
                  v-model.number="getJobDraft(job.jobKey).inactiveDays"
                  type="number"
                  min="1"
                  max="90"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                />
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Cooldown days</label>
                <input
                  v-model.number="getJobDraft(job.jobKey).cooldownDays"
                  type="number"
                  min="1"
                  max="90"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                />
              </div>
            </div>

            <div class="rounded-xl border border-border bg-surface-2 px-3 py-2 font-mono text-[10px] text-muted-foreground space-y-0.5">
              <p>Last run: {{ job.lastRunAt ? timeAgo(Date.parse(job.lastRunAt)) : "Never" }} · Status: {{ job.lastStatus ?? "—" }}</p>
              <p>Next run: {{ job.nextRunAt ? new Date(job.nextRunAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : "—" }}</p>
              <p class="break-all">Summary: {{ formatSummaryJson(job.lastSummary) }}</p>
            </div>

            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                :disabled="jobBusyKey !== null"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-3 font-bold text-primary-foreground disabled:opacity-50"
                @click="saveJobConfig(job.jobKey)"
              >
                <Loader2 v-if="jobBusyKey === `save:${job.jobKey}`" class="size-3 animate-spin" aria-hidden="true" />
                <span>Save</span>
              </button>
              <button
                type="button"
                :disabled="jobBusyKey !== null"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-3 font-semibold disabled:opacity-50"
                @click="triggerJob(job.jobKey, true)"
              >
                <Loader2 v-if="jobBusyKey === `dry:${job.jobKey}`" class="size-3 animate-spin" aria-hidden="true" />
                <span>Dry Run</span>
              </button>
              <button
                type="button"
                :disabled="jobBusyKey !== null"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-3 font-semibold disabled:opacity-50"
                @click="triggerJob(job.jobKey, false)"
              >
                <Loader2 v-if="jobBusyKey === `run:${job.jobKey}`" class="size-3 animate-spin" aria-hidden="true" />
                <Play v-else class="size-3 text-primary" aria-hidden="true" />
                <span>Run Now</span>
              </button>
            </div>
          </article>
        </div>

        <div class="space-y-3">
          <h2 class="font-display text-sm font-bold text-foreground">Send On-Demand Email</h2>
          <form class="surface-card space-y-3 p-4 text-xs" @submit.prevent="submitAdminEmail">
            <p class="text-[11px] text-muted-foreground">
              Sent via configured SMTP relay (provider-independent). Only metadata (template &amp; message ID) is logged to Admin Audit Log — email bodies are never stored in PostgreSQL.
            </p>

            <div class="grid gap-2 sm:grid-cols-2">
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Target type</label>
                <select
                  v-model="emailTargetType"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5"
                >
                  <option value="user">Consumer user</option>
                  <option value="host_org">Host organization</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-foreground">Template</label>
                <select
                  v-model="emailTemplateKey"
                  class="min-h-9 w-full rounded-xl border border-border bg-background px-2.5"
                >
                  <option value="admin_notice">General notice</option>
                  <option value="host_followup">Host follow-up</option>
                  <option value="enforcement_notice">Safety enforcement notice</option>
                </select>
              </div>
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-foreground">Target UUID</label>
              <input
                v-model="emailTargetId"
                type="text"
                required
                placeholder="00000000-0000-0000-0000-000000000000"
                class="min-h-9 w-full rounded-xl border border-border bg-background px-3 font-mono"
              />
            </div>

            <div v-if="emailTemplateKey !== 'enforcement_notice'" class="space-y-1">
              <label class="font-semibold text-foreground">Subject (optional)</label>
              <input
                v-model="emailSubject"
                type="text"
                maxlength="140"
                placeholder="Notice from DropNote"
                class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
              />
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-foreground">Message</label>
              <textarea
                v-model="emailMessage"
                rows="4"
                required
                maxlength="2000"
                placeholder="Write a clear plain-text message. HTML is escaped automatically."
                class="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-foreground">Audit reason (optional)</label>
              <input
                v-model="emailReason"
                type="text"
                maxlength="200"
                placeholder="e.g. Support ticket #42"
                class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
              />
            </div>

            <button
              type="submit"
              :disabled="emailSending"
              class="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
            >
              <Loader2 v-if="emailSending" class="size-3.5 animate-spin" aria-hidden="true" />
              <Send v-else class="size-3.5" aria-hidden="true" />
              <span>Send Email</span>
            </button>
          </form>
        </div>

        <!-- Structured Email Templates Editor & Live Sandboxed Preview -->
        <div class="space-y-3 lg:col-span-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-sm font-bold text-foreground">Email Templates</h2>
              <p class="text-[11px] text-muted-foreground">
                Edit transactional &amp; reminder copy safely. HTML is escaped automatically, placeholders are validated, and built-in code templates remain the fallback.
              </p>
            </div>
          </div>

          <div v-if="emailTemplates.length === 0" class="surface-card p-5 text-xs text-muted-foreground">
            No email templates loaded yet. Apply Migration 11 to persist template overrides.
          </div>

          <div v-else class="surface-card space-y-4 p-4 text-xs">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="tpl in emailTemplates"
                :key="tpl.key"
                type="button"
                :class="
                  cn(
                    'inline-flex min-h-8 items-center gap-1.5 rounded-xl border px-3 font-semibold',
                    selectedTemplateKey === tpl.key
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-secondary text-muted-foreground hover:text-foreground',
                  )
                "
                @click="selectTemplate(tpl.key)"
              >
                <span>{{ tpl.label }}</span>
                <span
                  :class="
                    cn(
                      'rounded px-1 py-0.5 text-[9px] uppercase',
                      tpl.isCustomized
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-background text-muted-foreground',
                    )
                  "
                >
                  {{ tpl.isCustomized ? "Custom" : "Default" }}
                </span>
              </button>
            </div>

            <div v-if="selectedTemplate" class="grid gap-4 lg:grid-cols-2">
              <form class="space-y-3" @submit.prevent="saveSelectedTemplate">
                <p class="text-[11px] text-muted-foreground">{{ selectedTemplate.description }}</p>

                <div class="rounded-xl border border-border bg-surface-2 px-3 py-2 text-[10px] space-y-1">
                  <p v-if="selectedTemplate.requiredTokens.length > 0">
                    <span class="font-bold text-foreground">Required:</span>
                    <code v-for="tk in selectedTemplate.requiredTokens" :key="tk" class="ml-1 rounded bg-background px-1 py-0.5 font-mono text-primary">&#123;&#123;{{ tk }}&#125;&#125;</code>
                  </p>
                  <p>
                    <span class="font-bold text-foreground">Allowed:</span>
                    <code v-for="tk in selectedTemplate.allowedTokens" :key="tk" class="ml-1 rounded bg-background px-1 py-0.5 font-mono text-muted-foreground">&#123;&#123;{{ tk }}&#125;&#125;</code>
                  </p>
                  <p v-if="selectedTemplate.forbiddenTokens.length > 0" class="text-destructive">
                    <span class="font-bold">Forbidden (privacy):</span>
                    <code v-for="tk in selectedTemplate.forbiddenTokens" :key="tk" class="ml-1 rounded bg-background px-1 py-0.5 font-mono">&#123;&#123;{{ tk }}&#125;&#125;</code>
                  </p>
                </div>

                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Subject</label>
                  <input
                    v-model="templateSubject"
                    type="text"
                    required
                    maxlength="160"
                    class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                  />
                </div>

                <div class="grid gap-2 sm:grid-cols-2">
                  <div class="space-y-1">
                    <label class="font-semibold text-foreground">Eyebrow</label>
                    <input
                      v-model="templateEyebrow"
                      type="text"
                      required
                      maxlength="60"
                      class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                    />
                  </div>
                  <div class="space-y-1">
                    <label class="font-semibold text-foreground">Heading</label>
                    <input
                      v-model="templateHeading"
                      type="text"
                      required
                      maxlength="120"
                      class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                    />
                  </div>
                </div>

                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Body text (separate paragraphs with a blank line)</label>
                  <textarea
                    v-model="templateBodyText"
                    rows="7"
                    required
                    maxlength="4000"
                    class="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px]"
                  />
                </div>

                <div class="space-y-1">
                  <label class="font-semibold text-foreground">Footer note (optional)</label>
                  <input
                    v-model="templateFooterNote"
                    type="text"
                    maxlength="300"
                    class="min-h-9 w-full rounded-xl border border-border bg-background px-3"
                  />
                </div>

                <p v-if="selectedTemplate.updatedByEmail && selectedTemplate.updatedAt" class="text-[10px] text-muted-foreground">
                  Last edited by {{ selectedTemplate.updatedByEmail }} · {{ timeAgo(Date.parse(selectedTemplate.updatedAt)) }}
                </p>

                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    :disabled="templateBusy"
                    class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 font-semibold disabled:opacity-50"
                    @click="previewSelectedTemplate"
                  >
                    <Eye class="size-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="submit"
                    :disabled="templateBusy"
                    class="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
                  >
                    <Loader2 v-if="templateBusy" class="size-3.5 animate-spin" aria-hidden="true" />
                    <span>Save Template</span>
                  </button>
                  <button
                    v-if="selectedTemplate.isCustomized"
                    type="button"
                    :disabled="templateBusy"
                    class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 font-semibold text-destructive disabled:opacity-50"
                    @click="resetSelectedTemplate"
                  >
                    <RotateCcw class="size-3.5" aria-hidden="true" />
                    <span>Reset to Default</span>
                  </button>
                </div>
              </form>

              <div class="space-y-2">
                <div class="rounded-xl border border-border bg-surface-2 px-3 py-2 text-[11px]">
                  <span class="font-semibold text-muted-foreground">Preview subject:</span>
                  <span class="ml-1 font-bold text-foreground">{{ templatePreviewSubject }}</span>
                </div>
                <iframe
                  sandbox=""
                  :srcdoc="templatePreviewHtml"
                  title="Email template preview"
                  class="h-[460px] w-full rounded-xl border border-border bg-white"
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <BaseModal
      :open="consolePasskeysOpen"
      label="Manage Console Passkeys"
      variant="dialog"
      panel-class="max-w-lg space-y-4 p-5"
      @close="consolePasskeysOpen = false"
    >
      <div class="space-y-1">
        <h2 class="font-display text-base font-bold text-foreground">Console Operator Passkeys</h2>
        <p class="text-xs text-muted-foreground">
          Manage platform biometrics and hardware security keys (e.g. YubiKey) for <strong>{{ admin?.email }}</strong>.
        </p>
      </div>
      <PasskeyListManager
        :passkeys="consolePasskeys"
        :loading="consolePasskeysLoading"
        :busy="consolePasskeyBusy"
        :supported="consolePasskeySupported"
        :error="consolePasskeyError"
        add-label="Add Passkey / Security Key"
        @add="enrollPasskey"
        @rename="renameConsolePasskey"
        @remove="deleteConsolePasskey"
      />
      <div class="flex justify-end">
        <button
          type="button"
          class="min-h-9 rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold"
          @click="consolePasskeysOpen = false"
        >
          Close
        </button>
      </div>
    </BaseModal>
  </main>
</template>
