<script setup lang="ts">
import { UiCard } from "@dropnote/ui";

defineProps<{
  title: string;
  description?: string;
}>();
</script>

<template>
  <UiCard padding="lg" class="flex flex-col items-center justify-center gap-2 text-center">
    <div v-if="$slots.icon" class="mb-1 text-muted-foreground">
      <slot name="icon" />
    </div>
    <p class="text-sm font-semibold text-foreground">{{ title }}</p>
    <p v-if="description" class="max-w-md text-xs text-muted-foreground">
      {{ description }}
    </p>
    <div v-if="$slots.action" class="mt-2">
      <slot name="action" />
    </div>
  </UiCard>
</template>
