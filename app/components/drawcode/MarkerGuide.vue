<script setup lang="ts">
import { ref, computed } from "vue";
import { ChevronDown, ChevronUp, FileText, NotebookPen, Sparkles } from "lucide-vue-next";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import SampleDrawCodeDoodle from "~/components/drawcode/SampleDrawCodeDoodle.vue";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    defaultExpanded?: boolean;
  }>(),
  {
    defaultExpanded: true,
  },
);

type CornerAnchorStyle = "donut" | "square";

const CORNER_STYLES: Array<{
  id: CornerAnchorStyle;
  badge: string;
  symbol: string;
  title: string;
  howTo: string;
  caption: string;
}> = [
  {
    id: "donut",
    badge: "Recommended",
    symbol: "○ + 3 ●",
    title: "Hollow Donut Top-Left (○ + 3 ●)",
    howTo:
      "Draw a hollow Donut (○) with a clear white center in the top-left corner and 3 solid dark dots (●) in the other 3 corners.",
    caption: "○ Hollow Donut Top-Left · 3 Solid Dots (●) in Other Corners",
  },
  {
    id: "square",
    badge: "Alternative",
    symbol: "■ + 3 ●",
    title: "Filled Square Top-Left (■ + 3 ●)",
    howTo:
      "Prefer a solid corner mark? Draw a filled Square (■) in the top-left corner and 3 solid dark dots (●) in the other 3 corners.",
    caption: "■ Filled Square Top-Left · 3 Solid Dots (●) in Other Corners",
  },
];

const isExpanded = ref(props.defaultExpanded);
const anchorStyle = ref<CornerAnchorStyle>("donut");

const activeStyle = computed(
  () => CORNER_STYLES.find((item) => item.id === anchorStyle.value) ?? CORNER_STYLES[0]!,
);

defineExpose({
  expand: () => {
    isExpanded.value = true;
  },
});
</script>

<template>
  <div class="surface-card overflow-hidden">
    <button
      type="button"
      :aria-expanded="isExpanded"
      class="theme-motion flex w-full items-center justify-between gap-3 border-b border-border px-4 py-3 text-left hover:bg-secondary/50"
      @click="isExpanded = !isExpanded"
    >
      <div class="flex min-w-0 items-center gap-2.5">
        <div class="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-1.5 text-emerald-500 dark:text-emerald-400">
          <NotebookPen class="size-4" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <p class="truncate font-display text-xs font-bold tracking-wide text-foreground">
            DropCode Guide ·
            <span class="font-mono text-primary">4 Corners (○ + 3 ●)</span>
          </p>
          <p class="truncate text-[11px] text-muted-foreground">
            Draw a Donut (○) or Square (■) top-left + 3 solid dots (●), then doodle inside.
          </p>
        </div>
      </div>

      <span class="p-1 text-muted-foreground">
        <ChevronUp v-if="isExpanded" class="size-4" aria-hidden="true" />
        <ChevronDown v-else class="size-4" aria-hidden="true" />
      </span>
    </button>

    <div v-if="isExpanded" class="space-y-4 p-4 sm:p-5">
      <div class="rounded-2xl border border-zinc-300 bg-[#faf7f0] p-4 text-zinc-900 shadow-inner">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-300 pb-2.5">
          <span class="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
            <FileText class="size-3.5 text-zinc-900" aria-hidden="true" />
            Physical DropCode Format
          </span>
          <span class="font-mono text-[10px] font-semibold text-emerald-800">
            {{ activeStyle.badge }} · 1:1 Scannable
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Top-left corner marker style"
          class="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-300 bg-zinc-200/70 p-1"
        >
          <button
            v-for="m in CORNER_STYLES"
            :key="m.id"
            type="button"
            role="tab"
            :aria-selected="anchorStyle === m.id"
            :class="
              cn(
                'theme-motion flex min-h-9 flex-col items-center justify-center rounded-lg px-2 py-1 text-center',
                anchorStyle === m.id
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'text-zinc-700 hover:bg-white/70',
              )
            "
            @click="anchorStyle = m.id"
          >
            <span class="font-mono text-[11px] font-bold leading-tight">{{ m.symbol }}</span>
            <span class="text-[9px] leading-tight opacity-85">{{ m.badge }}</span>
          </button>
        </div>

        <DrawCodeSlipFrame :anchor-style="anchorStyle" class="max-w-[240px]">
          <SampleDrawCodeDoodle />
        </DrawCodeSlipFrame>

        <p class="mt-3 text-center font-mono text-[10px] leading-snug text-zinc-700">
          {{ activeStyle.caption }}
        </p>
      </div>

      <div class="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
        <div class="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
          <p class="font-display font-bold text-foreground">1. Top-Left Anchor (○ or ■)</p>
          <p class="text-[11px] leading-relaxed text-muted-foreground">
            Draw a hollow Donut (○) — or a filled Square (■) — in the top-left corner so the
            scanner locks orientation instantly.
          </p>
        </div>

        <div class="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
          <p class="font-display font-bold text-foreground">2. 3 Solid Corner Dots (●)</p>
          <p class="text-[11px] leading-relaxed text-muted-foreground">
            Draw 3 matching solid dark dots in the other corners in a rough square. No border
            lines needed!
          </p>
        </div>

        <div class="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
          <p class="font-display font-bold text-foreground">3. Doodle in the Center</p>
          <p class="text-[11px] leading-relaxed text-muted-foreground">
            Draw your unique symbol in the middle, leaving a clean white gap around each of the
            4 corner markers.
          </p>
        </div>

        <div class="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
          <p class="font-display font-bold text-foreground">4. Any Paper, Bold Pen</p>
          <p class="text-[11px] leading-relaxed text-muted-foreground">
            Works on napkins, sticky notes, or receipts. Dark ink on light paper with even
            lighting scans fastest.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
        <Sparkles class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>Draw your 4-corner DropCode first, then point the camera or upload a photo.</span>
      </div>
    </div>
  </div>
</template>
