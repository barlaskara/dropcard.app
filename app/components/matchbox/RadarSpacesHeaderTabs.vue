<script setup lang="ts">
import { computed } from "vue";
import { Radio, Users } from "lucide-vue-next";
import { useMatchbox } from "~/composables/useMatchbox";
import { cn } from "~~/shared/utils";

defineProps<{
  active: "radar" | "spaces";
  radarCount?: number;
}>();

const { state, activeSpaceIds } = useMatchbox();

const activeSpacesCount = computed(() => {
  const byId = new Map(state.value.pools.map((p) => [p.id, p]));
  return activeSpaceIds.value.filter((id) => {
    const pool = byId.get(id);
    return pool !== undefined && (pool.id === "open" || pool.active);
  }).length;
});
</script>

<template>
  <nav
    aria-label="Radar and Spaces"
    class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
  >
    <NuxtLink
      to="/radar"
      :aria-current="active === 'radar' ? 'page' : undefined"
      :class="
        cn(
          'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
          active === 'radar'
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-foreground/80 hover:text-foreground',
        )
      "
    >
      <Radio class="size-4" aria-hidden="true" />
      <span>Radar</span>
      <span
        v-if="radarCount !== undefined && radarCount > 0"
        :class="
          cn(
            'font-mono text-[11px] tabular-nums',
            active === 'radar' ? 'opacity-90' : 'text-primary',
          )
        "
      >
        ({{ radarCount }})
      </span>
    </NuxtLink>

    <NuxtLink
      to="/spaces"
      :aria-current="active === 'spaces' ? 'page' : undefined"
      :class="
        cn(
          'theme-motion flex min-h-10 items-center justify-center gap-2 rounded-xl text-xs font-semibold',
          active === 'spaces'
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-foreground/80 hover:text-foreground',
        )
      "
    >
      <Users class="size-4" aria-hidden="true" />
      <span>Spaces</span>
      <span
        :class="
          cn(
            'font-mono text-[11px] tabular-nums',
            active === 'spaces' ? 'opacity-90' : 'text-primary',
          )
        "
      >
        ({{ activeSpacesCount }})
      </span>
    </NuxtLink>
  </nav>
</template>
