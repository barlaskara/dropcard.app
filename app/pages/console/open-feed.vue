<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { SpaceFeedPostDto } from "@dropnote/contracts";
import { EyeOff, MessageSquare, RefreshCw, Trash2, VolumeX } from "lucide-vue-next";
import { UiButton, UiCard } from "@dropnote/ui";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import ConsoleEmptyState from "~/components/console/ConsoleEmptyState.vue";
import ConsolePageHeader from "~/components/console/ConsolePageHeader.vue";
import ConsoleStatusBadge from "~/components/console/ConsoleStatusBadge.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

definePageMeta({ layout: "console" });
useSeoMeta({ title: "Open Space — DropNote Console", robots: "noindex" });

const loading = ref(true);
const posts = ref<SpaceFeedPostDto[]>([]);

async function loadPosts() {
  loading.value = true;
  try {
    const res = await apiClient.console.listOpenFeed();
    posts.value = res.posts;
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not load Open Space feed."));
  } finally {
    loading.value = false;
  }
}

async function moderate(
  targetId: string,
  action: "hide_post" | "delete_post" | "mute_author",
) {
  try {
    await apiClient.console.moderateOpenFeed({ targetId, action });
    toast.success("Open Space post moderated.");
    await loadPosts();
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Moderation failed."));
  }
}

onMounted(() => {
  void loadPosts();
});
</script>

<template>
  <div class="space-y-5">
    <ConsolePageHeader
      title="Open Space Feed"
      description="Moderate public posts visible in the global Open Space."
    >
      <template #actions>
        <UiButton variant="secondary" size="sm" :loading="loading" @click="loadPosts">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </UiButton>
      </template>
    </ConsolePageHeader>

    <ConsoleEmptyState
      v-if="!loading && posts.length === 0"
      title="No Open Space posts"
      description="There are no active posts in the Open Space feed."
    >
      <template #icon><MessageSquare class="size-6" aria-hidden="true" /></template>
    </ConsoleEmptyState>

    <div v-else class="space-y-3">
      <UiCard
        v-for="p in posts"
        :key="p.id"
        padding="sm"
        class="flex flex-wrap items-start justify-between gap-3"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-semibold text-foreground">{{ p.authorDisplayHint }}</span>
            <ConsoleStatusBadge :status="p.status" />
            <span class="text-muted-foreground">{{ timeAgo(p.createdAt) }}</span>
          </div>
          <p class="text-sm text-foreground">{{ p.body }}</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <UiButton size="sm" variant="secondary" class="min-h-8 px-2.5 text-[11px]" @click="moderate(p.id, 'hide_post')">
            <EyeOff class="size-3" aria-hidden="true" />
            <span>Hide</span>
          </UiButton>
          <UiButton size="sm" variant="outline" class="min-h-8 px-2.5 text-[11px]" @click="moderate(p.id, 'mute_author')">
            <VolumeX class="size-3" aria-hidden="true" />
            <span>Mute</span>
          </UiButton>
          <UiButton size="sm" variant="destructive" class="min-h-8 px-2.5 text-[11px]" @click="moderate(p.id, 'delete_post')">
            <Trash2 class="size-3" aria-hidden="true" />
            <span>Delete</span>
          </UiButton>
        </div>
      </UiCard>
    </div>
  </div>
</template>
