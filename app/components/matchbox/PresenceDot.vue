<script setup lang="ts">
import { computed } from "vue";
import type { Peer } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  presence: Peer["presence"];
}>();

const map = {
  active: { cls: "bg-emerald-500", label: "Present now" },
  idle: { cls: "bg-amber-500", label: "Idle" },
  left: { cls: "bg-muted-foreground", label: "Left the space" },
} as const;

const info = computed(() => map[props.presence]);
</script>

<template>
  <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
    <span :class="cn('size-2 rounded-full', info.cls)" aria-hidden="true" />
    <span>{{ info.label }}</span>
  </span>
</template>
