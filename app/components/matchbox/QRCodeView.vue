<script setup lang="ts">
import { QrCodeView } from "@dropnote/ui";

withDefaults(
  defineProps<{
    value: string;
    size?: number;
    label?: string;
  }>(),
  {
    size: 220,
  },
);
</script>

<template>
  <QrCodeView :value="value" :size="size" :label="label" />
</template>
