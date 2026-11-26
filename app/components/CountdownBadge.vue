<script setup lang="ts">
import { CountdownBadge as UiCountdownBadge } from "@dropnote/ui";

defineProps<{
  expiresAt: string | null;
}>();
</script>

<template>
  <UiCountdownBadge :expires-at="expiresAt" />
</template>
