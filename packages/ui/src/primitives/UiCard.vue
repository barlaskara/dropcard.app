<script setup lang="ts">
import { computed } from "vue";
import { cn } from "../utils/cn";

export type UiCardPadding = "none" | "sm" | "md" | "lg";
export type UiCardTone = "default" | "muted" | "warning" | "danger";

const props = withDefaults(
  defineProps<{
    padding?: UiCardPadding;
    tone?: UiCardTone;
  }>(),
  {
    padding: "md",
    tone: "default",
  },
);

const PADDING_CLASSES: Record<UiCardPadding, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6",
};

const TONE_CLASSES: Record<UiCardTone, string> = {
  default: "surface-card",
  muted: "rounded-2xl border border-border bg-secondary/40",
  warning: "surface-card border-amber-500/35 bg-amber-500/10",
  danger: "surface-card border-destructive/25 bg-destructive/10",
};

const classes = computed(() => cn(TONE_CLASSES[props.tone], PADDING_CLASSES[props.padding]));
</script>

<template>
  <div :class="classes">
    <slot />
  </div>
</template>
