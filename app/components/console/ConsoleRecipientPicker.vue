<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ConsoleHostOrgItemDto, ConsoleUserItemDto } from "@dropnote/contracts";
import { Building2, Loader2, Search, UserCheck, Users } from "lucide-vue-next";
import { UiButton, UiInput } from "@dropnote/ui";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { cn } from "~~/shared/utils";

export interface SelectedRecipientSummary {
  targetType: "user" | "host_org";
  targetId: string;
  email: string;
  displayLabel: string;
  statusBadge: string;
  summary: string;
}

const props = defineProps<{
  targetType: "user" | "host_org";
  targetId: string;
  selectedSummary?: SelectedRecipientSummary | null;
}>();

const emit = defineEmits<{
  (e: "update:targetType", value: "user" | "host_org"): void;
  (e: "select", value: SelectedRecipientSummary): void;
  (e: "clear"): void;
}>();

const picking = ref(!props.targetId);
const query = ref("");
const loading = ref(false);
const userResults = ref<ConsoleUserItemDto[]>([]);
const hostResults = ref<ConsoleHostOrgItemDto[]>([]);
const loadError = ref<string | null>(null);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function mapUserToSummary(u: ConsoleUserItemDto): SelectedRecipientSummary {
  return {
    targetType: "user",
    targetId: u.id,
    email: u.email,
    displayLabel: u.email,
    statusBadge: u.bannedAt ? "suspended" : "active",
    summary: `${u.strikeCount} strike${u.strikeCount === 1 ? "" : "s"} · ${u.passkeyCount} passkey${u.passkeyCount === 1 ? "" : "s"} · Reminders ${u.emailRemindersEnabled ? "on" : "off"}`,
  };
}

function mapHostToSummary(h: ConsoleHostOrgItemDto): SelectedRecipientSummary {
  const loc = [h.city, h.country].filter(Boolean).join(", ");
  return {
    targetType: "host_org",
    targetId: h.id,
    email: h.ownerEmail,
    displayLabel: h.businessName,
    statusBadge: h.verificationStatus,
    summary: `${h.planTier.toUpperCase()} · ${h.spacesCount} space${h.spacesCount === 1 ? "" : "s"}${loc ? ` · ${loc}` : ""}`,
  };
}

async function runSearch() {
  loading.value = true;
  loadError.value = null;
  const q = query.value.trim() || undefined;
  try {
    if (props.targetType === "user") {
      const res = await apiClient.console.listUsers({ search: q, status: "all", limit: 15 });
      userResults.value = res.users;
    } else {
      const res = await apiClient.console.listHosts({ search: q, limit: 15 });
      hostResults.value = res.organizations;
    }
  } catch {
    loadError.value = "Could not load matching recipients right now.";
  } finally {
    loading.value = false;
  }
}

function scheduleSearch() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void runSearch();
  }, 250);
}

function switchType(nextType: "user" | "host_org") {
  if (props.targetType === nextType) return;
  emit("update:targetType", nextType);
  emit("clear");
  query.value = "";
  picking.value = true;
}

function chooseUser(u: ConsoleUserItemDto) {
  emit("select", mapUserToSummary(u));
  picking.value = false;
}

function chooseHost(h: ConsoleHostOrgItemDto) {
  emit("select", mapHostToSummary(h));
  picking.value = false;
}

function openPicker() {
  picking.value = true;
  void runSearch();
}

watch(
  () => props.targetType,
  () => {
    if (picking.value) {
      void runSearch();
    }
  },
);

watch(
  () => props.targetId,
  (id) => {
    if (!id) {
      picking.value = true;
    }
  },
);

onMounted(() => {
  if (picking.value) {
    void runSearch();
  }
});

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer);
});
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-[11px] font-medium text-muted-foreground">Recipient</span>
      <div
        role="group"
        aria-label="Recipient type"
        class="inline-flex rounded-lg border border-border bg-secondary/60 p-0.5 text-[11px]"
      >
        <button
          type="button"
          :aria-pressed="targetType === 'user'"
          :class="
            cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium',
              targetType === 'user'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="switchType('user')"
        >
          <Users class="size-3" aria-hidden="true" />
          <span>Consumer User</span>
        </button>
        <button
          type="button"
          :aria-pressed="targetType === 'host_org'"
          :class="
            cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium',
              targetType === 'host_org'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="switchType('host_org')"
        >
          <Building2 class="size-3" aria-hidden="true" />
          <span>Host Organization</span>
        </button>
      </div>
    </div>

    <div
      v-if="selectedSummary && targetId && !picking"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/25 p-3"
    >
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex flex-wrap items-center gap-2">
          <UserCheck class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span class="truncate text-xs font-semibold text-foreground">
            {{ selectedSummary.displayLabel }}
          </span>
          <ConsoleStatusBadge :status="selectedSummary.statusBadge" />
        </div>
        <p class="truncate text-[11px] text-muted-foreground">
          {{ selectedSummary.email }}
        </p>
        <p class="text-[11px] text-muted-foreground">
          {{ selectedSummary.summary }}
        </p>
        <p class="font-mono text-[10px] text-muted-foreground/80">
          {{ selectedSummary.targetId }}
        </p>
      </div>
      <UiButton type="button" variant="outline" size="sm" @click="openPicker">
        Change
      </UiButton>
    </div>

    <div v-else class="space-y-2 rounded-xl border border-border bg-secondary/20 p-3">
      <div class="flex gap-2">
        <div class="flex-1">
          <UiInput
            v-model="query"
            :placeholder="
              targetType === 'user'
                ? 'Search consumer by email or exact UUID…'
                : 'Search host by business name, email, city, or UUID…'
            "
            @input="scheduleSearch"
          >
            <template #leading>
              <Search
                class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </template>
          </UiInput>
        </div>
        <UiButton
          v-if="targetId && selectedSummary"
          type="button"
          variant="ghost"
          size="sm"
          @click="picking = false"
        >
          Cancel
        </UiButton>
      </div>

      <p v-if="loadError" class="text-[11px] text-destructive">{{ loadError }}</p>

      <div v-if="loading" class="flex items-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 class="size-3.5 animate-spin text-primary" aria-hidden="true" />
        <span>Searching {{ targetType === 'user' ? 'users' : 'host organizations' }}…</span>
      </div>

      <div
        v-else-if="targetType === 'user' && userResults.length === 0"
        class="py-3 text-center text-[11px] text-muted-foreground"
      >
        No matching consumer users found.
      </div>

      <div
        v-else-if="targetType === 'host_org' && hostResults.length === 0"
        class="py-3 text-center text-[11px] text-muted-foreground"
      >
        No matching host organizations found.
      </div>

      <div v-else class="max-h-56 divide-y divide-border overflow-auto rounded-lg border border-border bg-card">
        <template v-if="targetType === 'user'">
          <button
            v-for="u in userResults"
            :key="u.id"
            type="button"
            class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-secondary/50"
            @click="chooseUser(u)"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate font-medium text-foreground">{{ u.email }}</p>
              <p class="truncate font-mono text-[10px] text-muted-foreground">
                {{ u.id }} · {{ u.strikeCount }} strike{{ u.strikeCount === 1 ? '' : 's' }} ·
                {{ u.passkeyCount }} passkey{{ u.passkeyCount === 1 ? '' : 's' }}
              </p>
            </div>
            <ConsoleStatusBadge :status="u.bannedAt ? 'suspended' : 'active'" />
          </button>
        </template>
        <template v-else>
          <button
            v-for="h in hostResults"
            :key="h.id"
            type="button"
            class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-secondary/50"
            @click="chooseHost(h)"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate font-medium text-foreground">{{ h.businessName }}</p>
              <p class="truncate text-[10px] text-muted-foreground">
                {{ h.ownerEmail }} · {{ h.city || '—' }}, {{ h.country }} · {{ h.spacesCount }} space{{ h.spacesCount === 1 ? '' : 's' }}
              </p>
            </div>
            <ConsoleStatusBadge :status="h.verificationStatus" />
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
