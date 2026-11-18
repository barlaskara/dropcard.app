<script setup lang="ts">
import { useAttrs } from "vue";
import { useMatchbox, HI_ALLOWANCE } from "~/composables/useMatchbox";
import { cn } from "~~/shared/utils";

defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
const { hiBalance } = useMatchbox();
</script>

<template>
  <NuxtLink
    to="/radar"
    :class="
      cn(
        'theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground tabular-nums hover:bg-secondary/80',
        attrs.class as string | undefined,
      )
    "
    title="Hi allowance — each Hi costs 1 and refunds after 24h if unanswered"
  >
    <span class="font-mono font-semibold text-primary">
      {{ hiBalance }}/{{ HI_ALLOWANCE }}
    </span>
    <span class="text-muted-foreground">Hi</span>
  </NuxtLink>
</template>
