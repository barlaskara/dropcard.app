<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { AirNoteDto } from "@dropnote/contracts";
import { EyeOff, MapPin, RefreshCw, Trash2 } from "lucide-vue-next";
import { UiButton, UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "AirNotes — DropNote Console", robots: "noindex" });

const loading = ref(true);
const notes = ref<AirNoteDto[]>([]);

async function loadNotes() {
  loading.value = true;
  try {
    const res = await apiClient.console.listAirNotes();
    notes.value = res.notes;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load public AirNotes."));
  } finally {
    loading.value = false;
  }
}

async function moderate(targetId: string, action: "hide_note" | "delete_note") {
  try {
    await apiClient.console.moderateAirNote({ targetId, action });
    toast.success("AirNote moderated.");
    await loadNotes();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "AirNote moderation failed."));
  }
}

onMounted(() => {
  void loadNotes();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Public AirNotes"
      description="Review and moderate active public proximity-locked AirNotes."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadNotes">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <ConsoleEmptyState
      v-if="!loading && notes.length === 0"
      title="No active public AirNotes"
      description="There are no public AirNotes to review right now."
    >
      <template #icon><MapPin class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <div v-else class="space-y-3">
      <UiCard
        v-for="n in notes"
        :key="n.id"
        padding="sm"
        class="flex flex-wrap items-start justify-between gap-3"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-semibold text-foreground">{{ n.authorDisplayHint }}</span>
            <span v-if="n.placeLabel" class="font-medium text-primary">{{ n.placeLabel }}</span>
            <ConsoleStatusBadge :status="n.status" />
            <span class="font-mono text-[11px] text-muted-foreground">{{ n.radiusM }}m</span>
          </div>
          <p class="text-sm text-foreground">{{ n.body }}</p>
        </div>
        <div class="flex gap-1.5">
          <UiButton size="sm" variant="secondary" class="min-h-8 px-2.5 text-[11px]" @click="moderate(n.id, 'hide_note')">
            <EyeOff class="size-3" aria-hidden="true" />
            <span>Hide</span>
          </UiButton>
          <UiButton size="sm" variant="destructive" class="min-h-8 px-2.5 text-[11px]" @click="moderate(n.id, 'delete_note')">
            <Trash2 class="size-3" aria-hidden="true" />
            <span>Delete</span>
          </UiButton>
        </div>
      </UiCard>
    </div>
  </div>
</template>
