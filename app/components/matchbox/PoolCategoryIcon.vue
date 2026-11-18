<script setup lang="ts">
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

withDefaults(
  defineProps<{
    category?: PoolCategory;
    kind?: MatchPool["kind"];
    className?: string;
  }>(),
  {
    className: "size-5",
  },
);
</script>

<template>
  <MapPin v-if="kind === 'gps'" :class="className" aria-hidden="true" />
  <Coffee v-else-if="category === 'cafe'" :class="className" aria-hidden="true" />
  <Music v-else-if="category === 'festival'" :class="className" aria-hidden="true" />
  <PartyPopper v-else-if="category === 'party'" :class="className" aria-hidden="true" />
  <GraduationCap v-else-if="category === 'uni'" :class="className" aria-hidden="true" />
  <Wine v-else-if="category === 'bar'" :class="className" aria-hidden="true" />
  <Sparkles v-else-if="category === 'event'" :class="className" aria-hidden="true" />
  <QrCode v-else :class="className" aria-hidden="true" />
</template>
