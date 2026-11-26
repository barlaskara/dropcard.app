<script setup lang="ts">
import type { Component } from "vue";
import { Lock } from "lucide-vue-next";
import { cn } from "../utils/cn";

export interface BottomNavItem {
  id: string;
  href: string;
  label: string;
  icon: Component;
  active: boolean;
  badge?: number;
  primary?: boolean;
  locked?: boolean;
  ariaLabel?: string;
}

defineProps<{
  items: BottomNavItem[];
  hidden?: boolean;
}>();

function formatBadge(count: number): string {
  return count > 99 ? "99+" : String(count);
}
</script>

<template>
  <nav
    v-show="!hidden"
    :aria-hidden="hidden ? 'true' : undefined"
    aria-label="Primary navigation"
    class="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/90 backdrop-blur-xl px-4 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] md:bottom-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[32rem] md:rounded-2xl md:border md:shadow-lift md:py-2.5 print:hidden"
  >
    <div class="mx-auto flex max-w-md items-end justify-between">
      <template v-for="item in items" :key="item.id">
        <slot v-if="$slots.link" name="link" :item="item" :badge-text="formatBadge(item.badge ?? 0)" />

        <a
          v-else-if="item.primary"
          :href="item.href"
          class="relative flex min-w-[3.25rem] flex-col items-center gap-1 px-2"
          :aria-label="item.ariaLabel ?? item.label"
        >
          <span class="-mt-5 grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lift ring-4 ring-background transition-transform active:scale-95">
            <component :is="item.icon" class="size-5" :stroke-width="2.5" aria-hidden="true" />
          </span>
          <span
            :class="
              cn(
                'whitespace-nowrap text-[10px] font-semibold tracking-wide',
                item.active ? 'text-primary' : 'text-muted-foreground',
              )
            "
          >
            {{ item.label }}
          </span>
        </a>

        <a
          v-else
          :href="item.href"
          :aria-label="item.ariaLabel ?? item.label"
          :class="
            cn(
              'theme-motion relative flex min-h-11 min-w-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1',
              item.active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
            )
          "
        >
          <span class="relative inline-flex items-center justify-center">
            <component
              :is="item.icon"
              class="size-5"
              :stroke-width="item.active ? 2.4 : 2"
              aria-hidden="true"
            />
            <span
              v-if="(item.badge ?? 0) > 0"
              class="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-background shadow-sm"
            >
              {{ formatBadge(item.badge ?? 0) }}
            </span>
            <Lock
              v-else-if="item.locked"
              class="absolute -top-1 -right-2 size-2.5 text-muted-foreground/80"
              aria-hidden="true"
            />
          </span>
          <span class="whitespace-nowrap text-[10px] font-medium tracking-wide">
            {{ item.label }}
          </span>
        </a>
      </template>
    </div>
  </nav>
</template>
