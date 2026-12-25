<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleAuditLogDto, ConsoleOverviewOutput } from "@dropnote/contracts";
import {
  Building2,
  Mail,
  MapPin,
  MessageSquare,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Users,
} from "lucide-vue-next";
import { UiButton, UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Overview — DropNote Console", robots: "noindex" });

const { isSuperAdmin } = useConsoleSession();
const loading = ref(true);
const overview = ref<ConsoleOverviewOutput | null>(null);
const recentLogs = ref<ConsoleAuditLogDto[]>([]);

async function loadOverview() {
  loading.value = true;
  try {
    const [ov, logs] = await Promise.all([
      apiClient.console.overview(),
      isSuperAdmin.value
        ? apiClient.console.listAuditLogs({ limit: 8 })
        : Promise.resolve({ logs: [] }),
    ]);
    overview.value = ov;
    recentLogs.value = logs.logs;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load overview metrics."));
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadOverview();
});
</script>

<template>
  <div class="space-y-6">
    <ConsolePageHeader
      title="Overview"
      description="Platform moderation metrics, operational shortcuts, and recent operator activity."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadOverview">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <section v-if="overview" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <UiCard padding="sm" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Host Venues (Unverified / Total)</p>
        <p class="font-mono text-2xl font-bold tabular-nums text-foreground">
          {{ overview.unverifiedHostOrgs }} / {{ overview.totalHostOrgs }}
        </p>
        <NuxtLink to="/console/hosts" class="inline-block text-xs font-medium text-primary hover:underline">
          Review venues →
        </NuxtLink>
      </UiCard>

      <UiCard padding="sm" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Open Space Posts</p>
        <p class="font-mono text-2xl font-bold tabular-nums text-foreground">
          {{ overview.openFeedPostsCount }}
        </p>
        <NuxtLink to="/console/open-feed" class="inline-block text-xs font-medium text-primary hover:underline">
          Moderate feed →
        </NuxtLink>
      </UiCard>

      <UiCard padding="sm" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Public AirNotes</p>
        <p class="font-mono text-2xl font-bold tabular-nums text-foreground">
          {{ overview.publicAirNotesCount }}
        </p>
        <NuxtLink to="/console/airnotes" class="inline-block text-xs font-medium text-primary hover:underline">
          Review AirNotes →
        </NuxtLink>
      </UiCard>

      <UiCard padding="sm" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Reports / Banned Users</p>
        <p class="font-mono text-2xl font-bold tabular-nums text-foreground">
          {{ overview.recentReportsCount }} / {{ overview.suspendedConsumerUsersCount }}
        </p>
        <NuxtLink to="/console/safety" class="inline-block text-xs font-medium text-primary hover:underline">
          Open reports →
        </NuxtLink>
      </UiCard>
    </section>

    <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <NuxtLink to="/console/users" class="group">
        <UiCard padding="sm" class="flex h-full items-start gap-3 transition-colors group-hover:border-primary/40">
          <Users class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="text-sm font-semibold text-foreground">Users</p>
            <p class="text-xs text-muted-foreground">Lookup accounts, strikes, bans.</p>
          </div>
        </UiCard>
      </NuxtLink>
      <NuxtLink to="/console/hosts" class="group">
        <UiCard padding="sm" class="flex h-full items-start gap-3 transition-colors group-hover:border-primary/40">
          <Building2 class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="text-sm font-semibold text-foreground">Host Venues</p>
            <p class="text-xs text-muted-foreground">Verify B2B host organizations.</p>
          </div>
        </UiCard>
      </NuxtLink>
      <NuxtLink to="/console/open-feed" class="group">
        <UiCard padding="sm" class="flex h-full items-start gap-3 transition-colors group-hover:border-primary/40">
          <MessageSquare class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="text-sm font-semibold text-foreground">Open Space</p>
            <p class="text-xs text-muted-foreground">Hide or remove public posts.</p>
          </div>
        </UiCard>
      </NuxtLink>
      <NuxtLink v-if="isSuperAdmin" to="/console/email/settings" class="group">
        <UiCard padding="sm" class="flex h-full items-start gap-3 transition-colors group-hover:border-primary/40">
          <Mail class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="text-sm font-semibold text-foreground">SMTP &amp; Email</p>
            <p class="text-xs text-muted-foreground">Provider config &amp; test send.</p>
          </div>
        </UiCard>
      </NuxtLink>
      <NuxtLink v-else to="/console/airnotes" class="group">
        <UiCard padding="sm" class="flex h-full items-start gap-3 transition-colors group-hover:border-primary/40">
          <MapPin class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="text-sm font-semibold text-foreground">AirNotes</p>
            <p class="text-xs text-muted-foreground">Moderate public geo-notes.</p>
          </div>
        </UiCard>
      </NuxtLink>
    </section>

    <section v-if="isSuperAdmin" class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="inline-flex items-center gap-1.5 font-display text-sm font-bold text-foreground">
          <ScrollText class="size-4 text-primary" aria-hidden="true" />
          <span>Recent Audit Activity</span>
        </h2>
        <NuxtLink to="/console/audit" class="text-xs font-medium text-primary hover:underline">
          View full audit log →
        </NuxtLink>
      </div>

      <UiCard padding="none" class="overflow-hidden">
        <div v-if="recentLogs.length === 0" class="p-6 text-center text-xs text-muted-foreground">
          No operator audit entries recorded yet.
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th class="px-4 py-2.5 font-semibold">Action</th>
                <th class="px-4 py-2.5 font-semibold">Operator</th>
                <th class="px-4 py-2.5 font-semibold">Target</th>
                <th class="px-4 py-2.5 font-semibold text-right">When</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="log in recentLogs" :key="log.id" class="hover:bg-secondary/30">
                <td class="px-4 py-2.5">
                  <ConsoleStatusBadge status="db" :label="log.action" class="font-mono text-[10px]" />
                </td>
                <td class="px-4 py-2.5 text-muted-foreground">{{ log.adminEmail }}</td>
                <td class="px-4 py-2.5 font-mono text-[11px] text-foreground">
                  {{ log.targetType }} · {{ log.targetId.slice(0, 8) }}
                </td>
                <td class="px-4 py-2.5 text-right text-muted-foreground">
                  {{ timeAgo(log.createdAt) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </UiCard>
    </section>

    <UiCard v-else padding="sm" tone="muted" class="flex items-start gap-2.5 text-xs text-muted-foreground">
      <ShieldAlert class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <p>Signed in as a <strong>Moderator</strong>. Contact a Super Admin to adjust SMTP settings, suspend accounts, or review the global audit log.</p>
    </UiCard>
  </div>
</template>
