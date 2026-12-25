<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { ConsoleHostOrgItemDto, HostVerificationStatusDto } from "@dropnote/contracts";
import { Building2, Mail, RefreshCw, Search, ShieldCheck } from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Host Venues — DropNote Console", robots: "noindex" });

const { isSuperAdmin } = useConsoleSession();
const loading = ref(true);
const hosts = ref<ConsoleHostOrgItemDto[]>([]);
const statusFilter = ref<"all" | HostVerificationStatusDto>("all");
const search = ref("");

const filteredHosts = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return hosts.value;
  return hosts.value.filter(
    (h) =>
      h.businessName.toLowerCase().includes(q) ||
      h.ownerEmail.toLowerCase().includes(q) ||
      (h.city ?? "").toLowerCase().includes(q),
  );
});

async function loadHosts() {
  loading.value = true;
  try {
    const res = await apiClient.console.listHosts(
      statusFilter.value === "all" ? {} : { status: statusFilter.value },
    );
    hosts.value = res.organizations;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load host organizations."));
  } finally {
    loading.value = false;
  }
}

async function reviewHost(orgId: string, action: "verify" | "unverify" | "suspend") {
  try {
    await apiClient.console.reviewHost({ orgId, action });
    toast.success(`Host status updated (${action}).`);
    await loadHosts();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not review host organization."));
  }
}

onMounted(() => {
  void loadHosts();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Host Venues"
      description="Review B2B Host Portal organizations and manage Verified Venue badges."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadHosts">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <div class="flex flex-wrap items-center gap-2">
      <div class="min-w-[220px] flex-1">
        <UiInput v-model="search" placeholder="Filter by business name, owner email, or city…">
          <template #leading>
            <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
          </template>
        </UiInput>
      </div>
      <div class="inline-flex rounded-lg border border-border bg-secondary/60 p-0.5 text-xs">
        <button
          v-for="opt in [
            { id: 'all', label: 'All' },
            { id: 'unverified', label: 'Unverified' },
            { id: 'verified', label: 'Verified' },
            { id: 'suspended', label: 'Suspended' },
          ]"
          :key="opt.id"
          type="button"
          :class="
            cn(
              'rounded-md px-3 py-1.5 font-medium',
              statusFilter === opt.id
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground',
            )
          "
          @click="statusFilter = opt.id as 'all' | HostVerificationStatusDto; loadHosts()"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <ConsoleEmptyState
      v-if="!loading && filteredHosts.length === 0"
      title="No host organizations found"
      description="No B2B Host Portal organizations match the active filter."
    >
      <template #icon><Building2 class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <UiCard v-else padding="none" class="overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-semibold">Organization</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Plan</th>
              <th class="px-4 py-3 font-semibold">Location</th>
              <th class="px-4 py-3 font-semibold">Spaces</th>
              <th class="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="org in filteredHosts" :key="org.id" class="hover:bg-secondary/25">
              <td class="px-4 py-3">
                <p class="font-semibold text-foreground">{{ org.businessName }}</p>
                <p class="text-[11px] text-muted-foreground">
                  {{ org.ownerEmail }}
                  <span v-if="org.taxOrRegId"> · ID: {{ org.taxOrRegId }}</span>
                </p>
              </td>
              <td class="px-4 py-3">
                <ConsoleStatusBadge :status="org.verificationStatus" />
              </td>
              <td class="px-4 py-3 uppercase text-[11px] font-semibold text-primary">
                {{ org.planTier }}
              </td>
              <td class="px-4 py-3 text-muted-foreground">
                {{ org.city || "—" }}, {{ org.country }}
              </td>
              <td class="px-4 py-3">
                <NuxtLink
                  :to="{ path: '/console/spaces', query: { orgId: org.id } }"
                  class="font-medium text-primary hover:underline"
                >
                  {{ org.spacesCount }} spaces
                </NuxtLink>
              </td>
              <td class="px-4 py-3">
                <div class="flex flex-wrap justify-end gap-1.5">
                  <UiButton
                    v-if="org.verificationStatus !== 'verified'"
                    size="sm"
                    variant="primary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="reviewHost(org.id, 'verify')"
                  >
                    <ShieldCheck class="size-3" aria-hidden="true" />
                    <span>Verify</span>
                  </UiButton>
                  <UiButton
                    v-if="org.verificationStatus === 'verified'"
                    size="sm"
                    variant="secondary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="reviewHost(org.id, 'unverify')"
                  >
                    Remove Badge
                  </UiButton>
                  <UiButton
                    v-if="isSuperAdmin && org.verificationStatus !== 'suspended'"
                    size="sm"
                    variant="destructive"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="reviewHost(org.id, 'suspend')"
                  >
                    Suspend
                  </UiButton>
                  <NuxtLink
                    v-if="isSuperAdmin"
                    :to="{
                      path: '/console/email/send',
                      query: {
                        targetType: 'host_org',
                        targetId: org.id,
                        templateKey: 'host_followup',
                        subject: `Regarding ${org.businessName}`,
                      },
                    }"
                  >
                    <UiButton size="sm" variant="outline" class="min-h-8 px-2.5 text-[11px]">
                      <Mail class="size-3" aria-hidden="true" />
                      <span>Email</span>
                    </UiButton>
                  </NuxtLink>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>
  </div>
</template>
