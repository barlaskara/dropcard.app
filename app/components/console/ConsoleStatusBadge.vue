<script setup lang="ts">
import { computed } from "vue";
import { UiBadge } from "@dropnote/ui";

type BadgeVariant = "default" | "primary" | "success" | "warning" | "destructive" | "outline";

const props = defineProps<{
  status: string;
  label?: string;
}>();

const variant = computed<BadgeVariant>(() => {
  const s = props.status.toLowerCase();
  if (s === "verified" || s === "active" || s === "ok" || s === "smtp" || s === "custom") {
    return "success";
  }
  if (
    s === "suspended" ||
    s === "banned" ||
    s === "revoked" ||
    s === "error" ||
    s === "removed"
  ) {
    return "destructive";
  }
  if (s === "unverified" || s === "partial" || s === "hidden" || s === "warning") {
    return "warning";
  }
  if (s === "super_admin" || s === "db") {
    return "primary";
  }
  if (s === "env" || s === "moderator") {
    return "outline";
  }
  return "default";
});

const displayText = computed(() => {
  if (props.label) return props.label;
  return props.status.replace(/_/g, " ");
});
</script>

<template>
  <UiBadge :variant="variant" class="capitalize">
    {{ displayText }}
  </UiBadge>
</template>
