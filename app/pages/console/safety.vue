<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleAbuseReportItemDto } from "@dropnote/contracts";
import { Mail, RefreshCw, ShieldAlert, Smartphone } from "lucide-vue-next";
import { UiButton, UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Abuse Reports — DropNote Console", robots: "noindex" });

const { isSuperAdmin } = useConsoleSession();
const loading = ref(true);
const reports = ref<ConsoleAbuseReportItemDto[]>([]);

async function loadReports() {
  loading.value = true;
  try {
    const res = await apiClient.console.listSafetyReports();
    reports.value = res.reports;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load abuse reports."));
  } finally {
    loading.value = false;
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
    await loadReports();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update account status."));
  }
}

async function toggleDeviceRevoke(deviceId: string, action: "revoke" | "unrevoke") {
  try {
    await apiClient.console.moderateDevice({
      deviceId,
      action,
      freezeChats: action === "revoke",
      reason: `Abuse report moderation: ${action}`,
    });
    toast.success(action === "revoke" ? "Anonymous device revoked." : "Device restored.");
    await loadReports();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update device status."));
  }
}

onMounted(() => {
  void loadReports();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Abuse Reports"
      description="Submitted community safety reports and account strike status."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadReports">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <ConsoleEmptyState
      v-if="!loading && reports.length === 0"
      title="No abuse reports"
      description="All clear — no safety reports are pending review."
    >
      <template #icon><ShieldAlert class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <UiCard v-else padding="none" class="overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-semibold">Report</th>
              <th class="px-4 py-3 font-semibold">Note</th>
              <th class="px-4 py-3 font-semibold">Account Status</th>
              <th class="px-4 py-3 font-semibold">Reported</th>
              <th v-if="isSuperAdmin" class="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="rep in reports" :key="rep.id" class="hover:bg-secondary/25">
              <td class="px-4 py-3">
                <p class="font-semibold uppercase text-foreground">{{ rep.targetKind }} · {{ rep.reason }}</p>
                <p class="font-mono text-[10px] text-muted-foreground">{{ rep.targetId.slice(0, 12) }}</p>
              </td>
              <td class="max-w-xs px-4 py-3 text-muted-foreground">
                {{ rep.note || "—" }}
              </td>
              <td class="px-4 py-3">
                <div v-if="rep.reportedUserId" class="flex flex-wrap items-center gap-1.5">
                  <ConsoleStatusBadge :status="rep.reportedUserBannedAt ? 'suspended' : 'active'" />
                  <span class="font-mono text-[10px] text-muted-foreground">
                    {{ rep.reportedUserStrikeCount }} strikes
                  </span>
                </div>
                <div v-else-if="rep.reportedDeviceId" class="space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <ConsoleStatusBadge :status="rep.reportedDeviceRevokedAt ? 'revoked' : 'active'" />
                    <span class="text-[10px] text-muted-foreground">Anonymous device</span>
                  </div>
                  <p class="font-mono text-[10px] text-muted-foreground">
                    {{ rep.reportedDeviceId.slice(0, 12) }}
                  </p>
                </div>
                <span v-else class="text-muted-foreground">Anonymous</span>
              </td>
              <td class="px-4 py-3 text-muted-foreground">{{ timeAgo(rep.createdAt) }}</td>
              <td v-if="isSuperAdmin" class="px-4 py-3">
                <div v-if="rep.reportedUserId" class="flex justify-end gap-1.5">
                  <NuxtLink
                    :to="{
                      path: '/console/email/send',
                      query: {
                        targetType: 'user',
                        targetId: rep.reportedUserId,
                        templateKey: 'enforcement_notice',
                      },
                    }"
                  >
                    <UiButton size="sm" variant="outline" class="min-h-8 px-2.5 text-[11px]">
                      <Mail class="size-3" aria-hidden="true" />
                      <span>Email</span>
                    </UiButton>
                  </NuxtLink>
                  <UiButton
                    v-if="!rep.reportedUserBannedAt"
                    size="sm"
                    variant="destructive"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="toggleUserBan(rep.reportedUserId, 'suspend')"
                  >
                    Suspend
                  </UiButton>
                  <UiButton
                    v-else
                    size="sm"
                    variant="secondary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="toggleUserBan(rep.reportedUserId, 'unban')"
                  >
                    Unban
                  </UiButton>
                </div>
                <div v-else-if="rep.reportedDeviceId" class="flex justify-end gap-1.5">
                  <NuxtLink
                    :to="{
                      path: '/console/devices',
                      query: { search: rep.reportedDeviceId },
                    }"
                  >
                    <UiButton size="sm" variant="outline" class="min-h-8 px-2.5 text-[11px]">
                      <Smartphone class="size-3" aria-hidden="true" />
                      <span>Device</span>
                    </UiButton>
                  </NuxtLink>
                  <UiButton
                    v-if="!rep.reportedDeviceRevokedAt"
                    size="sm"
                    variant="destructive"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="toggleDeviceRevoke(rep.reportedDeviceId, 'revoke')"
                  >
                    Revoke
                  </UiButton>
                  <UiButton
                    v-else
                    size="sm"
                    variant="secondary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="toggleDeviceRevoke(rep.reportedDeviceId, 'unrevoke')"
                  >
                    Restore
                  </UiButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
  </div>
</template>
