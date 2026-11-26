<script setup lang="ts">
import { UiAppShell } from "@dropnote/ui";
import { ArrowLeft } from "lucide-vue-next";
import HiBalanceChip from "~/components/matchbox/HiBalanceChip.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";

defineProps<{
  title: string;
  subtitle?: string;
  back?: { to: string; label?: string };
  hideDefaultRight?: boolean;
}>();
</script>

<template>
  <UiAppShell :title="title" :subtitle="subtitle">
    <template v-if="back" #back>
      <NuxtLink
        :to="back.to"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        <span class="sr-only sm:not-sr-only">{{ back.label ?? "Back" }}</span>
      </NuxtLink>
    </template>

    <template #right>
      <PWAInstallButton variant="compact" />
      <slot name="right">
        <HiBalanceChip v-if="!hideDefaultRight" class="hidden xs:inline-flex" />
      </slot>
    </template>

    <template v-if="$slots.tabs" #tabs>
      <slot name="tabs" />
    </template>

    <slot />
  </UiAppShell>
</template>
