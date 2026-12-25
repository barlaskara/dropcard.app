<script setup lang="ts">
import { onMounted, ref } from "vue";
import type {
  ConsoleDeviceItemDto,
  ConsoleDeviceModerateActionDto,
  ConsoleDevicesFilterDto,
} from "@dropnote/contracts";
import {
  BrushCleaning,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldBan,
  Smartphone,
  Trash2,
} from "lucide-vue-next";
import { UiButton, UiCard, UiInput, UiModal } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { useConsoleSession } from "~/composables/useConsoleSession";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Devices — DropNote Console", robots: "noindex" });

const route = useRoute();
const { isSuperAdmin } = useConsoleSession();

const search = ref(typeof route.query.search === "string" ? route.query.search : "");
const filter = ref<ConsoleDevicesFilterDto>("all");
const devices = ref<ConsoleDeviceItemDto[]>([]);
const loading = ref(true);

const modalDevice = ref<ConsoleDeviceItemDto | null>(null);
const modalAction = ref<ConsoleDeviceModerateActionDto>("revoke");
const modalReason = ref("");
const modalFreezeChats = ref(true);
const modalBusy = ref(false);

const cleanupOpen = ref(false);
const cleanupIdleDays = ref("30");
const cleanupBusy = ref(false);
const cleanupPreviewCount = ref<number | null>(null);

function formatDateTime(ms: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function loadDevices() {
  loading.value = true;
  try {
    const res = await apiClient.console.listDevices({
      search: search.value.trim() || undefined,
      filter: filter.value,
      idleDays: 30,
      limit: 50,
    });
    devices.value = res.devices;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load devices."));
  } finally {
    loading.value = false;
  }
}

function openActionModal(device: ConsoleDeviceItemDto, action: ConsoleDeviceModerateActionDto) {
  modalDevice.value = device;
  modalAction.value = action;
  modalReason.value = "";
  modalFreezeChats.value = action === "revoke";
}

async function confirmDeviceAction() {
  if (!modalDevice.value || modalBusy.value) return;
  modalBusy.value = true;
  try {
    const res = await apiClient.console.moderateDevice({
      deviceId: modalDevice.value.id,
      action: modalAction.value,
      freezeChats: modalAction.value === "revoke" ? modalFreezeChats.value : false,
      reason: modalReason.value.trim() || `Console device ${modalAction.value}`,
    });
    if (modalAction.value === "revoke") {
      toast.success(
        res.frozenChatsCount > 0
          ? `Device revoked (${res.frozenChatsCount} chat${res.frozenChatsCount === 1 ? "" : "s"} frozen).`
          : "Device revoked.",
      );
    } else if (modalAction.value === "unrevoke") {
      toast.success("Device restored.");
    } else {
      toast.success("Anonymous device deleted.");
    }
    modalDevice.value = null;
    await loadDevices();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update device."));
  } finally {
    modalBusy.value = false;
  }
}

function openCleanupModal() {
  cleanupOpen.value = true;
  cleanupPreviewCount.value = null;
}

async function runCleanup(dryRun: boolean) {
  if (cleanupBusy.value) return;
  const days = Math.min(365, Math.max(1, Math.floor(Number(cleanupIdleDays.value) || 30)));
  cleanupIdleDays.value = String(days);
  cleanupBusy.value = true;
  try {
    const res = await apiClient.console.cleanupDevices({ idleDays: days, dryRun });
    if (dryRun) {
      cleanupPreviewCount.value = res.deletedCount;
      toast.success(`${res.deletedCount} idle anonymous device${res.deletedCount === 1 ? "" : "s"} eligible.`);
    } else {
      toast.success(`Deleted ${res.deletedCount} idle anonymous device${res.deletedCount === 1 ? "" : "s"}.`);
      cleanupPreviewCount.value = null;
      cleanupOpen.value = false;
      await loadDevices();
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not run device cleanup."));
  } finally {
    cleanupBusy.value = false;
  }
}

onMounted(() => {
  void loadDevices();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Devices"
      description="Manage anonymous and email-linked cryptographic devices. Revoking a device clears its challenges, pairing codes, check-ins, and push subscriptions automatically. Chat content is never exposed."
    >
      <template #actions>
        <UiButton
          v-if="isSuperAdmin"
          variant="outline"
          size="sm"
          @click="openCleanupModal"
        >
          <BrushCleaning class="size-3.5" aria-hidden="true" />
          <span>Cleanup Idle Anonymous</span>
        </UiButton>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadDevices">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <form class="flex flex-wrap items-center gap-2" @submit.prevent="loadDevices">
      <div class="min-w-[240px] flex-1">
        <UiInput
          v-model="search"
          placeholder="Search by exact Device UUID, platform, or linked email…"
        >
          <template #leading>
            <Search
              class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </template>
        </UiInput>
      </div>
      <div class="inline-flex flex-wrap rounded-lg border border-border bg-secondary/60 p-0.5 text-xs">
        <button
          v-for="opt in [
            { id: 'all', label: 'All' },
            { id: 'anonymous', label: 'Anonymous' },
            { id: 'linked', label: 'Linked' },
            { id: 'revoked', label: 'Revoked' },
            { id: 'idle', label: 'Idle (30d+)' },
          ]"
          :key="opt.id"
          type="button"
          :class="
            cn(
              'rounded-md px-2.5 py-1.5 font-medium',
              filter === opt.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
            )
          "
          @click="filter = opt.id as ConsoleDevicesFilterDto; loadDevices()"
        >
          {{ opt.label }}
        </button>
      </div>
      <UiButton type="submit" size="sm" variant="primary" :loading="loading">
        Search
      </UiButton>
    </form>

    <ConsoleEmptyState
      v-if="!loading && devices.length === 0"
      title="No matching devices"
      description="Try clearing the search query or switching the filter."
    >
      <template #icon><Smartphone class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <UiCard v-else padding="none" class="overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-semibold">Device</th>
              <th class="px-4 py-3 font-semibold">Owner</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Activity</th>
              <th class="px-4 py-3 font-semibold">Last Seen</th>
              <th class="px-4 py-3 font-semibold">Created</th>
              <th v-if="isSuperAdmin" class="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="d in devices" :key="d.id" class="hover:bg-secondary/25">
              <td class="px-4 py-3">
                <p class="font-mono text-[11px] font-medium text-foreground">{{ d.id }}</p>
                <p class="text-[10px] text-muted-foreground">{{ d.platform || "Unknown platform" }}</p>
              </td>
              <td class="px-4 py-3">
                <NuxtLink
                  v-if="d.userEmail"
                  :to="{ path: '/console/users', query: { search: d.userEmail } }"
                  class="font-medium text-primary hover:underline"
                >
                  {{ d.userEmail }}
                </NuxtLink>
                <ConsoleStatusBadge v-else status="anonymous" />
              </td>
              <td class="px-4 py-3">
                <ConsoleStatusBadge :status="d.revokedAt ? 'revoked' : 'active'" />
              </td>
              <td class="px-4 py-3 font-mono text-[11px] tabular-nums text-muted-foreground whitespace-nowrap">
                {{ d.activeChatsCount }} chats · {{ d.abuseReportsCount }} reports · {{ d.pushSubscriptionsCount }} push
              </td>
              <td class="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                {{ formatDateTime(d.lastSeenAt) }}
              </td>
              <td class="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                {{ formatDateTime(d.createdAt) }}
              </td>
              <td v-if="isSuperAdmin" class="px-4 py-3">
                <div class="flex justify-end gap-1.5">
                  <UiButton
                    v-if="!d.revokedAt"
                    size="sm"
                    variant="destructive"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="openActionModal(d, 'revoke')"
                  >
                    <ShieldBan class="size-3" aria-hidden="true" />
                    <span>Revoke</span>
                  </UiButton>
                  <UiButton
                    v-else
                    size="sm"
                    variant="secondary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="openActionModal(d, 'unrevoke')"
                  >
                    <RotateCcw class="size-3" aria-hidden="true" />
                    <span>Restore</span>
                  </UiButton>
                  <UiButton
                    v-if="!d.userId"
                    size="sm"
                    variant="outline"
                    class="min-h-8 px-2.5 text-[11px] text-destructive"
                    @click="openActionModal(d, 'delete')"
                  >
                    <Trash2 class="size-3" aria-hidden="true" />
                    <span>Delete</span>
                  </UiButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <!-- Moderate Device Modal -->
    <UiModal
      :open="Boolean(modalDevice)"
      label="Confirm device action"
      variant="dialog"
      panel-class="max-w-md space-y-4 p-5"
      @close="!modalBusy && (modalDevice = null)"
    >
      <div class="space-y-1">
        <h2 class="font-display text-base font-bold text-foreground">
          {{
            modalAction === "revoke"
              ? "Revoke device?"
              : modalAction === "unrevoke"
                ? "Restore device?"
                : "Delete anonymous device?"
          }}
        </h2>
        <p class="font-mono text-[11px] text-muted-foreground">
          {{ modalDevice?.id }}
        </p>
        <p v-if="modalAction === 'delete'" class="text-xs text-destructive">
          This permanently deletes the unbound anonymous device, its messages, and its pending artifacts.
        </p>
      </div>

      <label
        v-if="modalAction === 'revoke'"
        class="flex items-center gap-2 text-xs text-foreground"
      >
        <input
          v-model="modalFreezeChats"
          type="checkbox"
          class="size-4 rounded border-border accent-primary"
        />
        <span>Also freeze active chats involving this device</span>
      </label>

      <UiInput
        v-model="modalReason"
        label="Audit reason"
        placeholder="e.g. Abuse report #18"
        :maxlength="200"
      />

      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" size="sm" :disabled="modalBusy" @click="modalDevice = null">
          Cancel
        </UiButton>
        <UiButton
          :variant="modalAction === 'unrevoke' ? 'primary' : 'destructive'"
          size="sm"
          :loading="modalBusy"
          @click="confirmDeviceAction"
        >
          {{
            modalAction === "revoke"
              ? "Revoke Device"
              : modalAction === "unrevoke"
                ? "Restore Device"
                : "Delete Device"
          }}
        </UiButton>
      </div>
    </UiModal>

    <!-- Cleanup Idle Anonymous Devices Modal -->
    <UiModal
      :open="cleanupOpen"
      label="Cleanup idle anonymous devices"
      variant="dialog"
      panel-class="max-w-md space-y-4 p-5"
      @close="!cleanupBusy && (cleanupOpen = false)"
    >
      <div class="space-y-1">
        <h2 class="font-display text-base font-bold text-foreground">
          Cleanup Idle Anonymous Devices
        </h2>
        <p class="text-xs text-muted-foreground">
          Runs <code class="font-mono">cleanup_expired_anonymous_devices()</code> to remove unbound anonymous devices with no active chats, notes, or recent check-ins.
        </p>
      </div>

      <UiInput
        v-model="cleanupIdleDays"
        label="Idle threshold (days)"
        type="number"
        min="1"
        max="365"
      />

      <p
        v-if="cleanupPreviewCount !== null"
        class="rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs text-foreground"
      >
        Dry run result: <strong>{{ cleanupPreviewCount }}</strong> eligible anonymous device{{ cleanupPreviewCount === 1 ? "" : "s" }}.
      </p>

      <div class="flex flex-wrap justify-end gap-2">
        <UiButton variant="secondary" size="sm" :disabled="cleanupBusy" @click="cleanupOpen = false">
          Cancel
        </UiButton>
        <UiButton variant="outline" size="sm" :loading="cleanupBusy" @click="runCleanup(true)">
          Preview (Dry Run)
        </UiButton>
        <UiButton variant="destructive" size="sm" :loading="cleanupBusy" @click="runCleanup(false)">
          Delete Idle Devices
        </UiButton>
      </div>
    </UiModal>
  </div>
</template>
