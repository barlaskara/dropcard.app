<script setup lang="ts">
import { computed } from "vue";
import { UiAppShell } from "@dropnote/ui";
import BackButton from "~/components/matchbox/BackButton.vue";
import HiBalanceChip from "~/components/matchbox/HiBalanceChip.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";

const BOTTOM_NAV_ROOT_PATHS = new Set(["/", "/radar", "/scan", "/chats", "/profile"]);

const props = defineProps<{
  title: string;
  subtitle?: string;
  back?: { to: string; label?: string };
  hideBack?: boolean;
  hideDefaultRight?: boolean;
}>();

const route = useRoute();

const showBack = computed(() => {
  if (props.hideBack) return false;
  if (props.back) return true;
  return !BOTTOM_NAV_ROOT_PATHS.has(route.path);
});
</script>

<template>
  <UiAppShell :title="title" :subtitle="subtitle">
    <template v-if="showBack" #back>
      <BackButton
        v-if="back"
        :to="back.to"
        :label="back.label ?? 'Back'"
      />
      <BackButton v-else label="Back" fallback="/" />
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
