<script setup lang="ts">
import { ref, computed, useAttrs, getCurrentInstance } from "vue";
import { Hand, Loader2 } from "lucide-vue-next";
import { toast } from "vue-sonner";
import MatchCelebration from "~/components/matchbox/MatchCelebration.vue";
import { useMatchbox } from "~/composables/useMatchbox";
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
const instance = getCurrentInstance();
const { sendWave, peer } = useMatchbox();
const celebrate = ref<"mutual" | "pending" | null>(null);
const target = computed(() => peer(props.peerId));

function handle() {
  if (instance?.vnode.props?.onWave) {
    emit("wave", props.peerId);
    return;
  }
  const { result } = sendWave(props.peerId);
  if (result === "no-balance") {
    toast.error("No Waves left", {
      description: "Unanswered Waves refund 24 hours after you send them.",
    });
    return;
  }
  if (result === "sent") {
    toast.success("Wave sent!", { description: "Refunds in 24h if they don't answer." });
    return;
  }
  celebrate.value = result;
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

  <MatchCelebration
    v-if="celebrate && target"
    :peer="target"
    :variant="celebrate"
    @close="celebrate = null"
  />
</template>
