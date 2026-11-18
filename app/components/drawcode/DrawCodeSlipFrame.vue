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
      'relative aspect-square w-full max-w-[280px] mx-auto bg-white rounded-xl border border-zinc-200 p-[8%] shadow-sm overflow-hidden select-none',
      className,
    ]"
  >
    <div aria-label="DrawCode 4-Corner Marker Frame" class="relative h-full w-full">
      <span
        v-if="anchorStyle === 'square'"
        aria-label="Top-Left Filled Square Marker"
        class="absolute top-0 left-0 block size-[14%] bg-zinc-950"
      />
      <span
        v-else
        aria-label="Top-Left Hollow Donut Marker"
        class="absolute top-0 left-0 block size-[16%] rounded-full border-[5px] border-zinc-950 bg-white"
      />

      <span
        aria-label="Top-Right Solid Dot Marker"
        class="absolute top-0 right-0 block size-[14%] rounded-full bg-zinc-950"
      />
      <span
        aria-label="Bottom-Right Solid Dot Marker"
        class="absolute right-0 bottom-0 block size-[14%] rounded-full bg-zinc-950"
      />
      <span
        aria-label="Bottom-Left Solid Dot Marker"
        class="absolute bottom-0 left-0 block size-[14%] rounded-full bg-zinc-950"
      />

      <div class="absolute inset-[18%] flex items-center justify-center">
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
  </div>
</template>
