<script setup lang="ts">
import { computed } from "vue";
import { cn } from "../utils/cn";

export type UiBadgeVariant =
  | "default"
  | "primary"
  | "success"
  | "warning"
  | "destructive"
  | "outline";

const props = withDefaults(
  defineProps<{
    variant?: UiBadgeVariant;
  }>(),
  {
    variant: "default",
  },
);

const VARIANT_CLASSES: Record<UiBadgeVariant, string> = {
  default: "bg-secondary text-secondary-foreground",
  primary: "bg-primary/15 text-primary border border-primary/30",
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
  destructive: "bg-destructive/15 text-destructive border border-destructive/30",
  outline: "border border-border bg-card text-foreground",
};

const classes = computed(() =>
  cn(
    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-tight",
    VARIANT_CLASSES[props.variant],
  ),
);
</script>

<template>
  <span :class="classes">
    <slot />
  </span>
</template>
