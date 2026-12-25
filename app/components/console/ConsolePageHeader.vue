<script setup lang="ts">
import { UiBadge } from "@dropnote/ui";

defineProps<{
  title: string;
  description?: string;
  badge?: string;
}>();
</script>

<template>
  <header class="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
    <div class="min-w-0 space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          {{ title }}
        </h1>
        <UiBadge v-if="badge" variant="outline">{{ badge }}</UiBadge>
      </div>
      <p v-if="description" class="max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
