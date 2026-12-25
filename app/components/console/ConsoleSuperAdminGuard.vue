<script setup lang="ts">
import { ShieldAlert } from "lucide-vue-next";
import { UiAlert, UiButton } from "@dropnote/ui";
import { useConsoleSession } from "~/composables/useConsoleSession";

const { isSuperAdmin } = useConsoleSession();
</script>

<template>
  <slot v-if="isSuperAdmin" />
  <UiAlert v-else tone="warning">
    <template #icon>
      <ShieldAlert class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
    </template>
    <div class="space-y-2">
      <p class="font-semibold text-foreground">Super-admin privileges required</p>
      <p class="text-xs text-muted-foreground">
        This section is restricted to root Console operators. Your current role can review users, abuse reports, venues, and public content.
      </p>
      <NuxtLink to="/console">
        <UiButton size="sm" variant="secondary">Back to Overview</UiButton>
      </NuxtLink>
    </div>
  </UiAlert>
</template>
