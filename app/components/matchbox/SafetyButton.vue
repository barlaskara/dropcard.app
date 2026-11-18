<script setup lang="ts">
import { useAttrs } from "vue";
import { Flag } from "lucide-vue-next";
import { cn } from "~~/shared/utils";

defineOptions({ inheritAttrs: false });

withDefaults(
  defineProps<{
    label?: string;
    compact?: boolean;
  }>(),
  {
    label: "Report or block",
    compact: false,
  },
);

const emit = defineEmits<{
  click: [];
}>();

const attrs = useAttrs();
</script>

<template>
  <button
    type="button"
    :aria-label="compact ? label : undefined"
    :title="compact ? label : undefined"
    :class="
      cn(
        'theme-motion inline-flex items-center justify-center rounded-full border border-border text-xs font-medium text-muted-foreground hover:bg-surface-2 hover:text-foreground',
        compact ? 'size-9' : 'min-h-9 gap-1.5 px-3 py-1.5',
        attrs.class as string | undefined,
      )
    "
    @click="emit('click')"
  >
    <Flag class="size-3.5" aria-hidden="true" />
    <span v-if="!compact">{{ label }}</span>
  </button>
</template>
