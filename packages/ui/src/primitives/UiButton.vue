<script setup lang="ts">
import { computed } from "vue";
import { Loader2 } from "lucide-vue-next";
import { cn } from "../utils/cn";

export type UiButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
export type UiButtonSize = "sm" | "md" | "lg" | "icon";

const props = withDefaults(
  defineProps<{
    variant?: UiButtonVariant;
    size?: UiButtonSize;
    type?: "button" | "submit" | "reset";
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
  }>(),
  {
    variant: "primary",
    size: "md",
    type: "button",
    loading: false,
    disabled: false,
    block: false,
  },
);

const VARIANT_CLASSES: Record<UiButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground shadow-soft hover:opacity-95",
  secondary: "border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
  outline: "border border-border bg-card text-foreground hover:bg-secondary/70",
  ghost: "text-muted-foreground hover:bg-secondary hover:text-foreground",
  destructive: "bg-destructive text-destructive-foreground shadow-soft hover:opacity-95",
};

const SIZE_CLASSES: Record<UiButtonSize, string> = {
  sm: "min-h-10 rounded-xl px-3 text-xs",
  md: "min-h-11 rounded-2xl px-4 text-sm",
  lg: "min-h-12 rounded-2xl px-5 text-sm",
  icon: "min-h-10 min-w-10 rounded-xl p-2",
};

const classes = computed(() =>
  cn(
    "theme-motion inline-flex items-center justify-center gap-2 font-bold select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    VARIANT_CLASSES[props.variant],
    SIZE_CLASSES[props.size],
    props.block && "w-full",
  ),
);
</script>

<template>
  <button :type="type" :disabled="disabled || loading" :class="classes">
    <Loader2 v-if="loading" class="size-4 shrink-0 animate-spin" aria-hidden="true" />
    <slot />
  </button>
</template>
