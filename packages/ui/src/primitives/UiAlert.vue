<script setup lang="ts">
import { computed } from "vue";
import { cn } from "../utils/cn";

export type UiAlertTone = "info" | "warning" | "destructive" | "success";

const props = withDefaults(
  defineProps<{
    tone?: UiAlertTone;
  }>(),
  {
    tone: "info",
  },
);

const TONE_CLASSES: Record<UiAlertTone, string> = {
  info: "border-border bg-secondary/50 text-foreground",
  warning: "border-amber-500/35 bg-amber-500/10 text-foreground",
  destructive: "border-destructive/25 bg-destructive/10 text-destructive",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

const classes = computed(() =>
  cn(
    "flex items-start gap-2.5 rounded-2xl border p-3 text-xs leading-relaxed",
    TONE_CLASSES[props.tone],
  ),
);
</script>

<template>
  <div role="alert" :class="classes">
    <slot name="icon" />
    <div class="min-w-0 flex-1">
      <slot />
    </div>
  </div>
</template>
