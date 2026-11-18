<script setup lang="ts">
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";

withDefaults(
  defineProps<{
    bitmap?: Uint8Array | null;
    anchorStyle?: "donut" | "square";
    className?: string;
  }>(),
  {
    bitmap: null,
    anchorStyle: "donut",
    className: "",
  },
);
</script>

<template>
  <div
    :class="[
      'relative aspect-square w-full max-w-[280px] mx-auto bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden select-none',
      className,
    ]"
  >
    <!-- TOP-LEFT: DONUT (Hollow orientation anchor) OR SQUARE -->
    <div
      v-if="anchorStyle === 'square'"
      aria-label="Top-Left Square Marker"
      title="Top-Left Square Marker"
      class="absolute top-[5%] left-[5%] size-[9.2%] bg-zinc-950"
    />
    <div
      v-else
      aria-label="Top-Left Donut Marker"
      title="Top-Left Donut Marker (Orientation Anchor)"
      class="absolute top-[5%] left-[5%] size-[9.2%] rounded-full bg-zinc-950 flex items-center justify-center"
    >
      <div class="size-[46%] rounded-full bg-white" />
    </div>

    <!-- TOP-RIGHT: SOLID CIRCLE -->
    <div
      aria-label="Top-Right Circle Marker"
      title="Top-Right Solid Circle Marker"
      class="absolute top-[5%] right-[5%] size-[9.2%] rounded-full bg-zinc-950"
    />

    <!-- BOTTOM-RIGHT: SOLID CIRCLE -->
    <div
      aria-label="Bottom-Right Circle Marker"
      title="Bottom-Right Solid Circle Marker"
      class="absolute bottom-[5%] right-[5%] size-[9.2%] rounded-full bg-zinc-950"
    />

    <!-- BOTTOM-LEFT: SOLID CIRCLE -->
    <div
      aria-label="Bottom-Left Circle Marker"
      title="Bottom-Left Solid Circle Marker"
      class="absolute bottom-[5%] left-[5%] size-[9.2%] rounded-full bg-zinc-950"
    />

    <!-- INNER 68% SCANNABLE DRAWING ZONE (matches MARGIN_CROP_RATIO = 0.16) -->
    <div class="absolute inset-[22.5%] flex items-center justify-center">
      <BitmapCanvas
        v-if="bitmap"
        :bitmap="bitmap"
        pixel-color="#09090b"
        bg-color="#ffffff"
        :show-border="false"
        class-name="w-full h-full rounded-none"
      />
      <slot v-else />
    </div>
  </div>
</template>
