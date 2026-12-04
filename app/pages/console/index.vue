<script setup lang="ts">
import { onMounted, ref } from "vue";
import type {
  AirNoteDto,
  ConsoleAbuseReportItemDto,
  ConsoleAdminUserDto,
  ConsoleAuditLogDto,
  ConsoleHostOrgItemDto,
  ConsoleOverviewOutput,
  SpaceFeedPostDto,
} from "@dropnote/contracts";
import {
  Building2,
  EyeOff,
  Fingerprint,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";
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
const tab = ref<"hosts" | "open" | "airnotes" | "safety">("hosts");

const hosts = ref<ConsoleHostOrgItemDto[]>([]);
const openPosts = ref<SpaceFeedPostDto[]>([]);
const airNotes = ref<AirNoteDto[]>([]);
const reports = ref<ConsoleAbuseReportItemDto[]>([]);
const auditLogs = ref<ConsoleAuditLogDto[]>([]);

async function refreshAll() {
  loading.value = true;
  try {
    const sess = await apiClient.console.session();
    if (!sess.authenticated || !sess.admin) {
      await navigateTo("/console/auth", { replace: true });
      return;
    }
    admin.value = sess.admin;

    const [ov, h, o, a, r, l] = await Promise.all([
      apiClient.console.overview(),
      apiClient.console.listHosts({}),
      apiClient.console.listOpenFeed(),
      apiClient.console.listAirNotes(),
      apiClient.console.listSafetyReports(),
      apiClient.console.listAuditLogs(),
    ]);
    overview.value = ov;
    hosts.value = h.organizations;
    openPosts.value = o.posts;
    airNotes.value = a.notes;
    reports.value = r.reports;
    auditLogs.value = l.logs;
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

async function enrollPasskey() {
  const res = await consoleAuthClient.addPasskey("Console Operator Passkey");
  if (res.error) {
    toast.error(res.error.message);
    return;
  }
  toast.success("Console Passkey added.");
  await refreshAll();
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
            @click="enrollPasskey"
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
      <nav class="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-secondary p-1 text-xs font-semibold sm:grid-cols-4">
        <button
          type="button"
          :class="cn('flex min-h-9 items-center justify-center gap-1.5 rounded-xl', tab === 'hosts' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')"
          @click="tab = 'hosts'"
        >
          <Building2 class="size-3.5 text-primary" aria-hidden="true" />
          <span>Venues ({{ hosts.length }})</span>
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
      </nav>

      <!-- TAB 1: Venues / Hosts -->
      <section v-if="tab === 'hosts'" class="space-y-3">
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
              {{ org.ownerEmail }} · {{ org.city || "No city" }}, {{ org.country }} · {{ org.spacesCount }} spaces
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
          </div>
        </article>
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
      <section v-else class="grid gap-4 lg:grid-cols-2">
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
            <div v-if="rep.reportedUserId" class="flex items-center justify-between border-t border-border pt-2">
              <span class="font-mono text-[10px] text-muted-foreground">
                Strikes: {{ rep.reportedUserStrikeCount }} · {{ rep.reportedUserBannedAt ? "SUSPENDED" : "Active" }}
              </span>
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
    </div>
  </main>
</template>
