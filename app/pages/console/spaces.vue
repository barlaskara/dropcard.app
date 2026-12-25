<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ConsoleSpaceItemDto, HostBusinessTypeDto } from "@dropnote/contracts";
import { MapPin, Pencil, RefreshCw, Search, X } from "lucide-vue-next";
import { UiButton, UiCard, UiInput, UiModal } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import VenueLocationPicker from "~/components/location/VenueLocationPicker.vue";
import { formatCoordsShort } from "~/features/location/geo";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Venue Spaces — DropNote Console", robots: "noindex" });

const route = useRoute();
const loading = ref(true);
const spaces = ref<ConsoleSpaceItemDto[]>([]);
const search = ref("");
const filterOrgId = ref<string | null>(
  typeof route.query.orgId === "string" ? route.query.orgId : null,
);

const editingSpace = ref<ConsoleSpaceItemDto | null>(null);
const editName = ref("");
const editCategory = ref<HostBusinessTypeDto>("cafe");
const editDesc = ref("");
const editLat = ref<number | null>(null);
const editLng = ref<number | null>(null);
const editRadiusM = ref(300);
const editTtlMin = ref(180);
const editActive = ref(true);
const editDiscoverable = ref(true);
const editPreapproval = ref(false);
const editFeedPaused = ref(false);
const editReason = ref("");
const savingEdit = ref(false);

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

async function loadSpaces() {
  loading.value = true;
  try {
    const res = await apiClient.console.listSpaces({
      orgId: filterOrgId.value || undefined,
      search: search.value.trim() || undefined,
    });
    spaces.value = res.spaces;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load venue Spaces."));
  } finally {
    loading.value = false;
  }
}

function clearOrgFilter() {
  filterOrgId.value = null;
  void loadSpaces();
}

function openEdit(sp: ConsoleSpaceItemDto) {
  editingSpace.value = sp;
  editName.value = sp.name;
  editCategory.value = asHostBusinessType(sp.category);
  editDesc.value = sp.blurb;
  editLat.value = sp.lat ?? null;
  editLng.value = sp.lng ?? null;
  editRadiusM.value = sp.radiusM ?? 300;
  editTtlMin.value = sp.checkinTtlMinutes ?? 180;
  editActive.value = sp.active;
  editDiscoverable.value = sp.discoverableOnMap !== false;
  editPreapproval.value = Boolean(sp.requirePreapproval);
  editFeedPaused.value = Boolean(sp.feedPaused);
  editReason.value = "";
}

async function saveSpaceEdit() {
  if (!editingSpace.value || savingEdit.value) return;
  savingEdit.value = true;
  try {
    const targetId = editingSpace.value.dbId ?? editingSpace.value.id;
    const res = await apiClient.console.updateSpace({
      spaceId: targetId,
      name: editName.value.trim(),
      category: editCategory.value,
      description: editDesc.value.trim(),
      lat: editLat.value,
      lng: editLng.value,
      radiusM: editRadiusM.value,
      checkinTtlMinutes: editTtlMin.value,
      active: editActive.value,
      discoverableOnMap: editDiscoverable.value,
      requirePreapproval: editPreapproval.value,
      feedPaused: editFeedPaused.value,
      reason: editReason.value.trim() || undefined,
    });
    spaces.value = spaces.value.map((s) =>
      (s.dbId ?? s.id) === (res.space.dbId ?? res.space.id) ? res.space : s,
    );
    editingSpace.value = null;
    toast.success(`Updated venue "${res.space.name}".`);
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not update venue Space."));
  } finally {
    savingEdit.value = false;
  }
}

onMounted(() => {
  void loadSpaces();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Venue Spaces"
      description="Inspect and edit geofenced venue Spaces, map discoverability, and pin coordinates."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadSpaces">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <form class="flex flex-wrap items-center gap-2" @submit.prevent="loadSpaces">
      <div class="min-w-[220px] flex-1">
        <UiInput v-model="search" placeholder="Search venue name, slug, or business…">
          <template #leading>
            <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
          </template>
        </UiInput>
      </div>
      <UiButton type="submit" size="sm" variant="primary" :loading="loading">Search</UiButton>
      <UiButton v-if="filterOrgId" size="sm" variant="outline" @click="clearOrgFilter">
        <X class="size-3" aria-hidden="true" />
        <span>Clear org filter</span>
      </UiButton>
    </form>

    <ConsoleEmptyState
      v-if="!loading && spaces.length === 0"
      title="No venue Spaces found"
      description="No Spaces match the current search or organization filter."
    >
      <template #icon><MapPin class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <UiCard v-else padding="none" class="overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-border bg-secondary/50 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-semibold">Venue</th>
              <th class="px-4 py-3 font-semibold">Host</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Geofence</th>
              <th class="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="sp in spaces" :key="sp.dbId ?? sp.id" class="hover:bg-secondary/25">
              <td class="px-4 py-3">
                <p class="font-semibold text-foreground">{{ sp.name }}</p>
                <p class="font-mono text-[10px] text-muted-foreground">
                  /join/{{ sp.id }} · {{ sp.category }}
                </p>
              </td>
              <td class="px-4 py-3 text-muted-foreground">
                {{ sp.hostBusinessName ? `${sp.hostBusinessName}` : "Casual Host" }}
              </td>
              <td class="px-4 py-3">
                <ConsoleStatusBadge
                  :status="sp.active ? 'active' : 'paused'"
                  :label="sp.active ? `${sp.liveVisitors ?? 0} live` : 'Paused'"
                />
              </td>
              <td class="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                {{ sp.radiusM ?? 300 }}m ·
                <span v-if="sp.lat != null && sp.lng != null">{{ formatCoordsShort(sp.lat, sp.lng) }}</span>
                <span v-else class="text-amber-600 dark:text-amber-400">No pin</span>
              </td>
              <td class="px-4 py-3 text-right">
                <UiButton size="sm" variant="secondary" class="min-h-8 px-2.5 text-[11px]" @click="openEdit(sp)">
                  <Pencil class="size-3" aria-hidden="true" />
                  <span>Edit Venue</span>
                </UiButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiModal
      :open="Boolean(editingSpace)"
      label="Edit venue Space"
      variant="dialog"
      panel-class="max-w-2xl max-h-[90vh] overflow-y-auto p-5"
      @close="!savingEdit && (editingSpace = null)"
    >
      <form v-if="editingSpace" class="space-y-4 text-xs" @submit.prevent="saveSpaceEdit">
        <div class="space-y-0.5">
          <h2 class="font-display text-base font-bold text-foreground">Edit {{ editingSpace.name }}</h2>
          <p class="font-mono text-[11px] text-muted-foreground">/join/{{ editingSpace.id }}</p>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <UiInput v-model="editName" label="Venue display name" :maxlength="60" required />
          <div class="space-y-1">
            <label class="block text-[11px] font-medium text-muted-foreground">Category</label>
            <select
              v-model="editCategory"
              class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none focus:border-ring"
            >
              <option v-for="t in BUSINESS_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option>
            </select>
          </div>
        </div>

        <UiInput v-model="editDesc" label="Description (text-only)" :maxlength="200" required />

        <VenueLocationPicker
          v-model:lat="editLat"
          v-model:lng="editLng"
          :radius-m="editRadiusM"
          :venue-label="editName || editingSpace.name"
        />

        <div class="grid gap-3 sm:grid-cols-3">
          <div class="space-y-1">
            <label class="block text-[11px] font-medium text-muted-foreground">Geofence (m)</label>
            <input
              v-model.number="editRadiusM"
              type="number"
              min="25"
              max="5000"
              class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
            />
          </div>
          <div class="space-y-1">
            <label class="block text-[11px] font-medium text-muted-foreground">Check-in TTL (min)</label>
            <input
              v-model.number="editTtlMin"
              type="number"
              min="15"
              max="1440"
              class="min-h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground"
            />
          </div>
          <UiInput v-model="editReason" label="Audit reason" placeholder="e.g. Corrected entrance pin" :maxlength="200" />
        </div>

        <div class="flex flex-wrap gap-4">
          <label class="inline-flex items-center gap-2"><input v-model="editActive" type="checkbox" class="accent-primary" /><span>Active</span></label>
          <label class="inline-flex items-center gap-2"><input v-model="editDiscoverable" type="checkbox" class="accent-primary" /><span>Discoverable on Map</span></label>
          <label class="inline-flex items-center gap-2"><input v-model="editPreapproval" type="checkbox" class="accent-primary" /><span>Require pre-approval</span></label>
          <label class="inline-flex items-center gap-2"><input v-model="editFeedPaused" type="checkbox" class="accent-primary" /><span>Feed paused</span></label>
        </div>

        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <UiButton variant="secondary" size="sm" :disabled="savingEdit" @click="editingSpace = null">Cancel</UiButton>
          <UiButton type="submit" variant="primary" size="sm" :loading="savingEdit">Save &amp; Audit</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>
