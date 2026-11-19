<script setup lang="ts">
import { useAttrs } from "vue";
import { DM_ALLOWANCE, HI_ALLOWANCE, useMatchbox } from "~/composables/useMatchbox";
import { useAuthed } from "~/composables/useAuthed";
import { cn } from "~~/shared/utils";

defineOptions({ inheritAttrs: false });

const attrs = useAttrs();
const { hiBalance, dmBalance } = useMatchbox();
const { authed } = useAuthed();
</script>

<template>
  <NuxtLink
    to="/radar"
    :class="
      cn(
        'theme-motion inline-flex min-h-9 items-center gap-2 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground tabular-nums hover:bg-secondary/80',
        attrs.class as string | undefined,
      )
    "
    title="24h rolling allowance — 10 His and 3 Direct Messages, refunding automatically after 24h"
  >
    <span class="inline-flex items-center gap-1">
      <span class="font-mono font-semibold text-primary">
        {{ hiBalance }}/{{ HI_ALLOWANCE }}
      </span>
      <span class="text-muted-foreground">Hi</span>
    </span>
    <template v-if="authed">
      <span class="text-border" aria-hidden="true">·</span>
      <span class="inline-flex items-center gap-1">
        <span class="font-mono font-semibold text-foreground">
          {{ dmBalance }}/{{ DM_ALLOWANCE }}
        </span>
        <span class="text-muted-foreground">DM</span>
      </span>
    </template>
  </NuxtLink>
</template>
