<script setup lang="ts">
import { ref, computed, watch, onMounted, useAttrs } from "vue";
import { detectGridSize, unpackBitmap, type GridSize } from "@dropnote/vision-core";

const props = withDefaults(
  defineProps<{
    bitmap: Uint8Array;
    gridSize?: GridSize;
    size?: number;
    fluid?: boolean;
    pixelColor?: string;
    bgColor?: string;
    showBorder?: boolean;
  }>(),
  {
    size: 128,
    fluid: false,
    pixelColor: "#171615",
    bgColor: "#f7f3ea",
    showBorder: true,
  },
);

const attrs = useAttrs();
const attrClass = computed(() => (typeof attrs.class === "string" ? attrs.class : ""));

const canvasRef = ref<HTMLCanvasElement | null>(null);
const resolvedGrid = computed<GridSize>(() => props.gridSize || detectGridSize(props.bitmap));

function parseHexColor(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return fallback;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return [r, g, b];
}

function draw() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const grid = resolvedGrid.value;
  const packedBytes = grid === 128 ? 2048 : 512;
  const totalPixels = grid * grid;
  const unpacked = props.bitmap.length === packedBytes ? unpackBitmap(props.bitmap, grid) : props.bitmap;

  const imgData = ctx.createImageData(grid, grid);
  const data = imgData.data;

  const [inkR, inkG, inkB] = parseHexColor(props.pixelColor, [23, 22, 21]);
  const [bgR, bgG, bgB] = parseHexColor(props.bgColor, [247, 243, 234]);

  for (let i = 0; i < totalPixels; i++) {
    const isInk = (unpacked[i] ?? 0) > 0;
    const idx = i * 4;
    if (isInk) {
      data[idx] = inkR;
      data[idx + 1] = inkG;
      data[idx + 2] = inkB;
      data[idx + 3] = 255;
    } else {
      data[idx] = bgR;
      data[idx + 1] = bgG;
      data[idx + 2] = bgB;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

onMounted(draw);
watch(
  () => [props.bitmap, resolvedGrid.value, props.pixelColor, props.bgColor],
  draw,
);

const canvasStyle = computed(() => ({
  width: props.fluid || attrClass.value.includes("w-full") ? "100%" : `${props.size}px`,
  height: props.fluid || attrClass.value.includes("h-full") ? "100%" : `${props.size}px`,
  imageRendering: "pixelated" as const,
  backgroundColor: props.bgColor,
}));
</script>

<template>
  <canvas
    ref="canvasRef"
    :width="resolvedGrid"
    :height="resolvedGrid"
    :style="canvasStyle"
    :class="[
      '[image-rendering:pixelated] [image-rendering:-webkit-optimize-contrast]',
      attrClass.includes('rounded-') ? '' : 'rounded-lg',
      showBorder ? 'border border-zinc-300 shadow-sm' : '',
    ]"
  />
</template>
