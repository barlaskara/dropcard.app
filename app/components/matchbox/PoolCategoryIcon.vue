<script setup lang="ts">
import { computed, useAttrs } from "vue";
import {
  Coffee,
  GraduationCap,
  MapPin,
  Music,
  PartyPopper,
  QrCode,
  Sparkles,
  Wine,
} from "lucide-vue-next";
import type { MatchPool, PoolCategory } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  category?: PoolCategory;
  kind?: MatchPool["kind"];
}>();

const attrs = useAttrs();

const iconComponent = computed(() => {
  if (props.kind === "gps") return MapPin;
  switch (props.category) {
    case "cafe":
      return Coffee;
    case "festival":
      return Music;
    case "party":
      return PartyPopper;
    case "uni":
      return GraduationCap;
    case "bar":
      return Wine;
    case "event":
      return Sparkles;
    default:
      return QrCode;
  }
});
</script>

<template>
  <component
    :is="iconComponent"
    :class="cn('size-5', attrs.class as string | undefined)"
    aria-hidden="true"
  />
</template>
