<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleUserItemDto } from "@dropnote/contracts";
import { Mail, RefreshCw, Search, ShieldBan, ShieldCheck, Users } from "lucide-vue-next";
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
useSeoMeta({ title: "Users — DropNote Console", robots: "noindex" });

const { isSuperAdmin } = useConsoleSession();

const search = ref("");
const status = ref<"all" | "active" | "suspended">("all");
const users = ref<ConsoleUserItemDto[]>([]);
const loading = ref(true);

const modalUser = ref<ConsoleUserItemDto | null>(null);
const modalAction = ref<"suspend" | "unban">("suspend");
const modalReason = ref("");
const modalBusy = ref(false);

async function loadUsers() {
  loading.value = true;
  try {
    const res = await apiClient.console.listUsers({
      search: search.value.trim() || undefined,
      status: status.value,
      limit: 50,
    });
    users.value = res.users;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load users."));
  } finally {
    loading.value = false;
  }
}

function openBanModal(user: ConsoleUserItemDto, action: "suspend" | "unban") {
  modalUser.value = user;
  modalAction.value = action;
  modalReason.value = "";
}

async function confirmBanAction() {
  if (!modalUser.value || modalBusy.value) return;
  modalBusy.value = true;
  try {
    await apiClient.console.setUserBan({
      userId: modalUser.value.id,
      action: modalAction.value,
      reason: modalReason.value.trim() || `Console ${modalAction.value}`,
    });
    toast.success(
      modalAction.value === "suspend" ? "Account suspended." : "Account unbanned.",
    );
    modalUser.value = null;
    await loadUsers();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update account status."));
  } finally {
    modalBusy.value = false;
  }
}

function formatDateTime(ms: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

onMounted(() => {
  void loadUsers();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Users"
      description="Lean consumer account lookup for moderation and support. Private chats and DMs are never exposed here."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadUsers">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <form class="flex flex-wrap items-center gap-2" @submit.prevent="loadUsers">
      <div class="min-w-[240px] flex-1">
        <UiInput
          v-model="search"
          placeholder="Search by exact UUID or email substring…"
        >
          <template #leading>
            <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
          </template>
        </UiInput>
      </div>
      <div class="inline-flex rounded-lg border border-border bg-secondary/60 p-0.5 text-xs">
        <button
          v-for="opt in [
            { id: 'all', label: 'All' },
            { id: 'active', label: 'Active' },
            { id: 'suspended', label: 'Suspended' },
          ]"
          :key="opt.id"
          type="button"
          :class="
            cn(
              'rounded-md px-3 py-1.5 font-medium',
              status === opt.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
            )
          "
          @click="status = opt.id as 'all' | 'active' | 'suspended'; loadUsers()"
        >
          {{ opt.label }}
        </button>
      </div>
      <UiButton type="submit" size="sm" variant="primary" :loading="loading">
        Search
      </UiButton>
    </form>

    <ConsoleEmptyState
      v-if="!loading && users.length === 0"
      title="No matching users"
      description="Try clearing the search query or switching the status filter."
    >
      <template #icon><Users class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <UiCard v-else padding="none" class="overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-semibold">User</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Strikes</th>
              <th class="px-4 py-3 font-semibold">Passkeys</th>
              <th class="px-4 py-3 font-semibold">Last Active</th>
              <th class="px-4 py-3 font-semibold">Created</th>
              <th v-if="isSuperAdmin" class="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="u in users" :key="u.id" class="hover:bg-secondary/25">
              <td class="px-4 py-3">
                <p class="font-medium text-foreground">{{ u.email }}</p>
                <p class="font-mono text-[10px] text-muted-foreground">{{ u.id }}</p>
              </td>
              <td class="px-4 py-3">
                <ConsoleStatusBadge :status="u.bannedAt ? 'suspended' : 'active'" />
              </td>
              <td class="px-4 py-3 font-mono tabular-nums">{{ u.strikeCount }}</td>
              <td class="px-4 py-3 font-mono tabular-nums">{{ u.passkeyCount }}</td>
              <td class="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                {{ formatDateTime(u.lastActiveAt) }}
              </td>
              <td class="px-4 py-3 font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                {{ formatDateTime(u.createdAt) }}
              </td>
              <td v-if="isSuperAdmin" class="px-4 py-3">
                <div class="flex justify-end gap-1.5">
                  <NuxtLink
                    :to="{
                      path: '/console/email/send',
                      query: {
                        targetType: 'user',
                        targetId: u.id,
                        templateKey: u.bannedAt ? 'enforcement_notice' : 'admin_notice',
                      },
                    }"
                  >
                    <UiButton size="sm" variant="outline" class="min-h-8 px-2.5 text-[11px]">
                      <Mail class="size-3" aria-hidden="true" />
                      <span>Email</span>
                    </UiButton>
                  </NuxtLink>
                  <UiButton
                    v-if="!u.bannedAt"
                    size="sm"
                    variant="destructive"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="openBanModal(u, 'suspend')"
                  >
                    <ShieldBan class="size-3" aria-hidden="true" />
                    <span>Suspend</span>
                  </UiButton>
                  <UiButton
                    v-else
                    size="sm"
                    variant="secondary"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="openBanModal(u, 'unban')"
                  >
                    <ShieldCheck class="size-3" aria-hidden="true" />
                    <span>Unban</span>
                  </UiButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiModal
      :open="Boolean(modalUser)"
      label="Confirm account enforcement"
      variant="dialog"
      panel-class="max-w-md space-y-4 p-5"
      @close="!modalBusy && (modalUser = null)"
    >
      <div class="space-y-1">
        <h2 class="font-display text-base font-bold text-foreground">
          {{ modalAction === "suspend" ? "Suspend account?" : "Unban account?" }}
        </h2>
        <p class="text-xs text-muted-foreground">
          {{ modalUser?.email }}
        </p>
      </div>

      <UiInput
        v-model="modalReason"
        label="Reason (recorded in audit log & enforcement email)"
        placeholder="e.g. Confirmed harassment report"
        :maxlength="200"
      />

      <div class="flex justify-end gap-2">
        <UiButton variant="secondary" size="sm" :disabled="modalBusy" @click="modalUser = null">
          Cancel
        </UiButton>
        <UiButton
          :variant="modalAction === 'suspend' ? 'destructive' : 'primary'"
          size="sm"
          :loading="modalBusy"
          @click="confirmBanAction"
        >
          {{ modalAction === "suspend" ? "Suspend Account" : "Unban Account" }}
        </UiButton>
      </div>
    </UiModal>
  </div>
</template>
