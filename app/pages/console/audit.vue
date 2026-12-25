<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleAuditLogDto } from "@dropnote/contracts";
import { RefreshCw, ScrollText } from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Audit Log — DropNote Console", robots: "noindex" });

const loading = ref(true);
const logs = ref<ConsoleAuditLogDto[]>([]);
const actionFilter = ref("");
const adminEmailFilter = ref("");
const limit = ref(100);
const expandedId = ref<string | null>(null);

async function loadLogs() {
  loading.value = true;
  try {
    const res = await apiClient.console.listAuditLogs({
      action: actionFilter.value.trim() || undefined,
      adminEmail: adminEmailFilter.value.trim() || undefined,
      limit: limit.value,
    });
    logs.value = res.logs;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load audit logs."));
  } finally {
    loading.value = false;
  }
}

function hasMetadata(log: ConsoleAuditLogDto): boolean {
  return Boolean(log.metadata && Object.keys(log.metadata).length > 0);
}

onMounted(() => {
  void loadLogs();
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="Audit Log"
        description="Append-only record of operator logins, moderation actions, email settings changes, and passkey updates."
      >
        <template #actions>
          <UiButton variant="secondary" size="sm" :loading="loading" @click="loadLogs">
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <form class="flex flex-wrap items-end gap-2" @submit.prevent="loadLogs">
        <div class="min-w-[180px] flex-1">
          <UiInput v-model="actionFilter" label="Action" placeholder="e.g. email_settings_updated" />
        </div>
        <div class="min-w-[200px] flex-1">
          <UiInput v-model="adminEmailFilter" label="Operator email" placeholder="admin@dropnote.ch" />
        </div>
        <div class="space-y-1">
          <label class="block text-[11px] font-medium text-muted-foreground">Limit</label>
          <select v-model.number="limit" class="min-h-10 rounded-xl border border-border bg-background px-3 text-xs text-foreground">
            <option :value="50">50</option>
            <option :value="100">100</option>
            <option :value="200">200</option>
          </select>
        </div>
        <UiButton type="submit" size="sm" variant="primary" :loading="loading">Filter</UiButton>
      </form>

      <ConsoleEmptyState
        v-if="!loading && logs.length === 0"
        title="No audit log entries"
        description="No operator actions match the current filters."
      >
        <template #icon><ScrollText class="size-6" aria-hidden="true" /></template>
      </ConsoleEmptyState>

      <UiCard v-else padding="none" class="overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">When</th>
                <th class="px-4 py-3 font-semibold">Operator</th>
                <th class="px-4 py-3 font-semibold">Action</th>
                <th class="px-4 py-3 font-semibold">Target</th>
                <th class="px-4 py-3 font-semibold">Reason</th>
                <th class="px-4 py-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <template v-for="log in logs" :key="log.id">
                <tr class="hover:bg-secondary/25">
                  <td class="whitespace-nowrap px-4 py-3 text-muted-foreground">
                    {{ timeAgo(log.createdAt) }}
                  </td>
                  <td class="px-4 py-3 text-foreground">{{ log.adminEmail }}</td>
                  <td class="px-4 py-3">
                    <ConsoleStatusBadge status="db" :label="log.action" class="font-mono text-[10px]" />
                  </td>
                  <td class="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                    {{ log.targetType }} · {{ log.targetId.slice(0, 12) }}
                  </td>
                  <td class="max-w-xs px-4 py-3 text-muted-foreground">{{ log.reason || "—" }}</td>
                  <td class="px-4 py-3 text-right">
                    <button
                      v-if="hasMetadata(log)"
                      type="button"
                      class="text-xs font-medium text-primary hover:underline"
                      @click="expandedId = expandedId === log.id ? null : log.id"
                    >
                      {{ expandedId === log.id ? "Hide" : "JSON" }}
                    </button>
                    <span v-else class="text-muted-foreground">—</span>
                  </td>
                </tr>
                <tr v-if="expandedId === log.id" class="bg-secondary/30">
                  <td colspan="6" class="px-4 py-3">
                    <pre class="overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[11px] text-foreground">{{ JSON.stringify(log.metadata, null, 2) }}</pre>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </UiCard>
    </div>
  </ConsoleSuperAdminGuard>
</template>
