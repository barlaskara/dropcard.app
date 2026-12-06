<script setup lang="ts">
import { MapPin, MessagesSquare, X } from "lucide-vue-next";
import { useAuthed } from "~/composables/useAuthed";

defineProps<{
  pendingChatsCount?: number;
}>();

const emit = defineEmits<{
  hide: [];
}>();

const { canAccessRadarSpaces } = useAuthed();
</script>

<template>
  <div class="surface-card space-y-3 p-4">
    <div class="flex items-start justify-between gap-3">
      <div class="space-y-1">
        <p class="text-xs font-bold text-foreground">How DropCodes work</p>
        <p class="text-xs leading-relaxed text-muted-foreground">
          Draw a quick DropCode, capture it here, and hand it over — no printer needed. Every
          DropCode immediately creates a <strong class="text-foreground">Pending Chat</strong>.
        </p>
      </div>
      <button
        type="button"
        class="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
        aria-label="Hide guideline"
        @click="emit('hide')"
      >
        <X class="size-3.5" aria-hidden="true" />
        <span>Hide</span>
      </button>
    </div>

    <ol class="list-inside list-decimal space-y-1 text-xs text-muted-foreground">
      <li>
        Draw <strong class="text-foreground">4 corner markers</strong> — a hollow
        <strong class="text-foreground">Donut (○)</strong> or
        <strong class="text-foreground">Square (■)</strong> in the top-left corner and
        <strong class="text-foreground">3 solid dots (●)</strong> in the other corners — then
        doodle inside.
      </li>
      <li>
        Align your drawing inside the camera frame to capture
        <strong class="text-foreground">3–5 scans</strong> for consensus.
      </li>
      <li>Attach a short note and hand the DropCode to someone nearby to scan.</li>
    </ol>

    <div class="flex flex-wrap gap-3 border-t border-border pt-2.5 text-xs font-semibold">
      <NuxtLink to="/chats" class="inline-flex items-center gap-1 text-primary hover:underline">
        <MessagesSquare class="size-3.5" aria-hidden="true" />
        <span>Pending Chats{{ pendingChatsCount ? ` (${pendingChatsCount})` : "" }}</span>
      </NuxtLink>
      <NuxtLink
        v-if="canAccessRadarSpaces"
        to="/spaces"
        class="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        <MapPin class="size-3.5" aria-hidden="true" />
        <span>Join or Host a Café / Uni Space</span>
      </NuxtLink>
    </div>
  </div>
</template>
