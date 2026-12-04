<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  AirNoteDto,
  ConsoleAbuseReportItemDto,
  ConsoleAdminUserDto,
  ConsoleAuditLogDto,
  ConsoleHostOrgItemDto,
  ConsoleOverviewOutput,
  ConsoleSpaceItemDto,
  HostBusinessTypeDto,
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
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";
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
const tab = ref<"hosts" | "open" | "airnotes" | "safety">("hosts");

const hosts = ref<ConsoleHostOrgItemDto[]>([]);
const spaces = ref<ConsoleSpaceItemDto[]>([]);
const openPosts = ref<SpaceFeedPostDto[]>([]);
const airNotes = ref<AirNoteDto[]>([]);
const reports = ref<ConsoleAbuseReportItemDto[]>([]);
const auditLogs = ref<ConsoleAuditLogDto[]>([]);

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

    const [ov, h, sp, o, a, r, l] = await Promise.all([
      apiClient.console.overview(),
      apiClient.console.listHosts({}),
      apiClient.console.listSpaces({}),
      apiClient.console.listOpenFeed(),
      apiClient.console.listAirNotes(),
      apiClient.console.listSafetyReports(),
      apiClient.console.listAuditLogs(),
    ]);
    overview.value = ov;
    hosts.value = h.organizations;
    spaces.value = sp.spaces;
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
