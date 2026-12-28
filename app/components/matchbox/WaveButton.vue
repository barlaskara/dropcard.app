<script setup lang="ts">
import { useAttrs } from "vue";
import { Hand, Loader2 } from "lucide-vue-next";
import { cn } from "~~/shared/utils";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    peerId: string;
    sent: boolean;
    busy?: boolean;
    size?: "sm" | "md";
  }>(),
  {
    busy: false,
    size: "md",
  },
);

const emit = defineEmits<{
  wave: [peerId: string];
}>();

const attrs = useAttrs();

function handle() {
  emit("wave", props.peerId);
}
</script>

<template>
  <button
    type="button"
    :disabled="sent || busy"
    :class="
      cn(
        'theme-motion inline-flex items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground shadow-soft hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'min-h-10 w-full px-3 text-xs' : 'min-h-12 px-5 text-sm',
        attrs.class as string | undefined,
      )
    "
    @click="handle"
  >
    <Loader2 v-if="busy" class="size-4 animate-spin" aria-hidden="true" />
    <Hand v-else class="size-4" aria-hidden="true" />
    <span>{{ sent ? "Wave sent" : busy ? "Sending…" : "Wave" }}</span>
  </button>
</template>
