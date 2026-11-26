<script setup lang="ts">
import { UiModal } from "@dropnote/ui";

withDefaults(
  defineProps<{
    open: boolean;
    label: string;
    variant?: "sheet" | "dialog";
    backdropClass?: string;
    panelClass?: string;
    closeOnBackdrop?: boolean;
  }>(),
  {
    variant: "sheet",
    backdropClass: "bg-black/75 backdrop-blur-sm",
    panelClass: "",
    closeOnBackdrop: true,
  },
);

const emit = defineEmits<{
  close: [];
}>();
</script>

<template>
  <UiModal
    :open="open"
    :label="label"
    :variant="variant"
    :backdrop-class="backdropClass"
    :panel-class="panelClass"
    :close-on-backdrop="closeOnBackdrop"
    @close="emit('close')"
  >
    <slot />
  </UiModal>
</template>
