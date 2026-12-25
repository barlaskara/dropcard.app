<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleOperatorItemDto } from "@dropnote/contracts";
import { Plus, RefreshCw, ShieldCheck } from "lucide-vue-next";
import { UiButton, UiCard, UiInput } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import ConsoleSuperAdminGuard from "~/components/console/ConsoleSuperAdminGuard.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Operators — DropNote Console", robots: "noindex" });

const loading = ref(true);
const operators = ref<ConsoleOperatorItemDto[]>([]);
const newEmail = ref("");
const newReason = ref("");
const saving = ref(false);

async function loadOperators() {
  loading.value = true;
  try {
    const res = await apiClient.console.listOperators();
    operators.value = res.operators;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load operators."));
  } finally {
    loading.value = false;
  }
}

async function addModerator() {
  if (saving.value || !newEmail.value.trim()) return;
  saving.value = true;
  try {
    await apiClient.console.updateOperator({
      email: newEmail.value.trim(),
      role: "moderator",
      reason: newReason.value.trim() || "Added moderator",
    });
    toast.success("Moderator added.");
    newEmail.value = "";
    newReason.value = "";
    await loadOperators();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not add moderator."));
  } finally {
    saving.value = false;
  }
}

async function toggleBan(op: ConsoleOperatorItemDto) {
  try {
    await apiClient.console.updateOperator({
      email: op.email,
      role: op.role,
      banned: !op.bannedAt,
      reason: op.bannedAt ? "Operator reinstated" : "Operator revoked",
    });
    toast.success(op.bannedAt ? "Operator reinstated." : "Operator revoked.");
    await loadOperators();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update operator."));
  }
}

onMounted(() => {
  void loadOperators();
});
</script>

<template>
  <ConsoleSuperAdminGuard>
    <div class="space-y-5">
      <ConsolePageHeader
        title="Operators & Roles"
        description="Manage Moderator accounts. Root Super Admins are anchored strictly in runtime environment configuration."
      >
        <template #actions>
          <UiButton variant="secondary" size="sm" :loading="loading" @click="loadOperators">
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </UiButton>
        </template>
      </ConsolePageHeader>

      <UiCard>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="addModerator">
          <div class="min-w-[220px] flex-1">
            <UiInput v-model="newEmail" type="email" label="Add moderator email" placeholder="mod@dropnote.ch" required />
          </div>
          <div class="min-w-[200px] flex-1">
            <UiInput v-model="newReason" label="Note (optional)" placeholder="Trust & safety team" :maxlength="200" />
          </div>
          <UiButton type="submit" size="sm" variant="primary" :loading="saving">
            <Plus class="size-3.5" aria-hidden="true" />
            <span>Add Moderator</span>
          </UiButton>
        </form>
      </UiCard>

      <UiCard padding="none" class="overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">Email</th>
                <th class="px-4 py-3 font-semibold">Role</th>
                <th class="px-4 py-3 font-semibold">Status</th>
                <th class="px-4 py-3 font-semibold">Passkeys</th>
                <th class="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="op in operators" :key="op.id" class="hover:bg-secondary/25">
                <td class="px-4 py-3 font-medium text-foreground">{{ op.email }}</td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <ConsoleStatusBadge :status="op.role" />
                    <span v-if="op.isEnvRoot" class="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                      <ShieldCheck class="size-3" aria-hidden="true" />
                      Env root
                    </span>
                  </div>
                </td>
                <td class="px-4 py-3">
                  <ConsoleStatusBadge :status="op.bannedAt ? 'suspended' : 'active'" />
                </td>
                <td class="px-4 py-3 font-mono tabular-nums">{{ op.passkeyCount }}</td>
                <td class="px-4 py-3 text-right">
                  <span v-if="op.isEnvRoot" class="text-[11px] text-muted-foreground">Managed in env</span>
                  <UiButton
                    v-else
                    size="sm"
                    :variant="op.bannedAt ? 'secondary' : 'destructive'"
                    class="min-h-8 px-2.5 text-[11px]"
                    @click="toggleBan(op)"
                  >
                    {{ op.bannedAt ? "Reinstate" : "Revoke" }}
                  </UiButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </UiCard>
    </div>
  </ConsoleSuperAdminGuard>
</template>
