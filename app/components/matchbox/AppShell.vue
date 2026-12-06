<script setup lang="ts">
import { computed } from "vue";
import { UiAppShell } from "@dropnote/ui";
import BackButton from "~/components/matchbox/BackButton.vue";
import WaveBalanceChip from "~/components/matchbox/WaveBalanceChip.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import { useAuthed } from "~/composables/useAuthed";
import { isMainNavPath } from "~/utils/navigation";

const props = defineProps<{
  title: string;
  subtitle?: string;
  back?: { to: string; label?: string };
  hideBack?: boolean;
  hideDefaultRight?: boolean;
}>();

const route = useRoute();
const { canAccessRadarSpaces } = useAuthed();
const isMainNav = computed(() => isMainNavPath(route.path));

const showBack = computed(() => {
  if (props.hideBack) return false;
  if (props.back) return true;
  return !isMainNav.value;
});
</script>

<template>
  <UiAppShell :title="title" :subtitle="subtitle" :reserve-top-right-space="isMainNav">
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
        <WaveBalanceChip
          v-if="canAccessRadarSpaces && !hideDefaultRight"
          class="hidden xs:inline-flex"
        />
      </slot>
    </template>

    <template v-if="$slots.tabs" #tabs>
      <slot name="tabs" />
    </template>

    <slot />
  </UiAppShell>
</template>
