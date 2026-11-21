<script setup lang="ts">
import { computed } from "vue";
import {
  getSquaredDetectionBox,
  type MarkerDetectionResult,
  type Point,
} from "~~/shared/drawcode";

const props = defineProps<{
  detection: MarkerDetectionResult | null;
  videoWidth: number;
  videoHeight: number;
  isProcessing?: boolean;
  statusLabel?: string;
  showGuideMarkers?: boolean;
}>();

function getInsetQuad(corners: [Point, Point, Point, Point], insetRatio = 0.15): Point[] {
  const cx = (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4;
  const cy = (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4;
  return corners.map((p) => ({
    x: p.x + (cx - p.x) * insetRatio,
    y: p.y + (cy - p.y) * insetRatio,
  }));
}

const corners = computed(() => props.detection?.corners ?? null);
const isFound = computed(() => Boolean(props.detection?.found && corners.value && corners.value.length === 4));
const hints = computed(() => props.detection?.hints || []);
const innerQuad = computed(() =>
  isFound.value && corners.value ? getInsetQuad(corners.value, 0.15) : null,
);
const box = computed(() => getSquaredDetectionBox(props.videoWidth, props.videoHeight));
const cornerBracketLen = computed(() => Math.max(20, Math.round(box.value.width * 0.08)));

// Guide marker size: large enough to be a clear alignment target.
// Placed at the 4 corners of the scan box, inset by markerInset so they sit inside the frame.
// Always visible (even after lock) so user can keep markers aligned.
const markerR = computed(() => Math.max(20, Math.round(box.value.width * 0.11)));
const markerInset = computed(() => markerR.value + 6);

// Guide marker centers — TL, TR, BR, BL (clockwise from top-left, matching slip layout).
const guideMarkers = computed(() => {
  const { x, y, width } = box.value;
  const ins = markerInset.value;
  return [
    { x: x + ins,         y: y + ins,         kind: "donut" }, // TL — hollow donut (orientation anchor)
    { x: x + width - ins, y: y + ins,         kind: "dot"   }, // TR — solid dot
    { x: x + width - ins, y: y + width - ins, kind: "dot"   }, // BR — solid dot
    { x: x + ins,         y: y + width - ins, kind: "dot"   }, // BL — solid dot
  ];
});

function isDonutMarker(idx: number) {
  if (idx !== 0) return false;
  const meta = props.detection?.overlay?.markerCenters?.[idx];
  return meta ? Boolean(meta.isDonut) : true;
}

function isSquareMarker(idx: number) {
  return idx === 0 && !isDonutMarker(idx);
}
</script>

<template>
  <div
    v-if="videoWidth && videoHeight"
    class="absolute inset-0 pointer-events-none overflow-hidden select-none"
  >
    <svg
      class="w-full h-full"
      :viewBox="`0 0 ${videoWidth} ${videoHeight}`"
      preserveAspectRatio="xMidYMid slice"
    >
      <path
        :d="`M 0 0 H ${videoWidth} V ${videoHeight} H 0 Z M ${box.x} ${box.y} V ${box.y + box.width} H ${box.x + box.width} V ${box.y} Z`"
        fill="rgba(0, 0, 0, 0.42)"
        fill-rule="evenodd"
      />

      <rect
        :x="box.x"
        :y="box.y"
        :width="box.width"
        :height="box.width"
        fill="none"
        :stroke="isFound ? 'rgba(16, 185, 129, 0.6)' : 'rgba(255, 255, 255, 0.4)'"
        stroke-width="1.5"
        :stroke-dasharray="isFound ? 'none' : '4 4'"
        rx="12"
      />

      <!-- Guide markers: visible in paper slip mode so user can keep paper markers aligned to corners.
           Red when searching, dimmed to 40% opacity once the slip is locked (green overlay takes over). -->
      <g v-if="props.showGuideMarkers !== false" :opacity="isFound ? 0.40 : 0.82">
        <g
          v-for="(gm, idx) in guideMarkers"
          :key="idx"
          :transform="`translate(${gm.x}, ${gm.y})`"
        >
          <!-- TL: hollow donut — orientation anchor marker (○) -->
          <g v-if="gm.kind === 'donut'">
            <circle :r="markerR" fill="rgba(239,68,68,0.15)" stroke="#ef4444" stroke-width="3" />
            <circle :r="markerR * 0.38" fill="rgba(0,0,0,0.4)" stroke="#ef4444" stroke-width="1.5" />
          </g>
          <!-- TR / BR / BL: solid dot markers (●) -->
          <g v-else>
            <circle :r="markerR" fill="rgba(239,68,68,0.15)" stroke="#ef4444" stroke-width="3" />
            <circle :r="markerR * 0.38" fill="#ef4444" />
          </g>
        </g>
      </g>

      <!-- Top-Left bracket -->
      <path
        :d="`M ${box.x} ${box.y + cornerBracketLen} V ${box.y + 8} Q ${box.x} ${box.y} ${box.x + 8} ${box.y} H ${box.x + cornerBracketLen}`"
        fill="none"
        :stroke="isFound ? '#10b981' : '#ffffff'"
        stroke-width="3.5"
        stroke-linecap="round"
      />
      <!-- Top-Right -->
      <path
        :d="`M ${box.x + box.width - cornerBracketLen} ${box.y} H ${box.x + box.width - 8} Q ${box.x + box.width} ${box.y} ${box.x + box.width} ${box.y + 8} V ${box.y + cornerBracketLen}`"
        fill="none"
        :stroke="isFound ? '#10b981' : '#ffffff'"
        stroke-width="3.5"
        stroke-linecap="round"
      />
      <!-- Bottom-Right -->
      <path
        :d="`M ${box.x + box.width} ${box.y + box.width - cornerBracketLen} V ${box.y + box.width - 8} Q ${box.x + box.width} ${box.y + box.width} ${box.x + box.width - 8} ${box.y + box.width} H ${box.x + box.width - cornerBracketLen}`"
        fill="none"
        :stroke="isFound ? '#10b981' : '#ffffff'"
        stroke-width="3.5"
        stroke-linecap="round"
      />
      <!-- Bottom-Left -->
      <path
        :d="`M ${box.x + cornerBracketLen} ${box.y + box.width} H ${box.x + 8} Q ${box.x} ${box.y + box.width} ${box.x} ${box.y + box.width - 8} V ${box.y + box.width - cornerBracketLen}`"
        fill="none"
        :stroke="isFound ? '#10b981' : '#ffffff'"
        stroke-width="3.5"
        stroke-linecap="round"
      />

      <g v-if="!isFound" stroke="rgba(255, 255, 255, 0.35)" stroke-width="1.5">
        <line
          :x1="box.x + box.width / 2 - 10"
          :y1="box.y + box.width / 2"
          :x2="box.x + box.width / 2 + 10"
          :y2="box.y + box.width / 2"
        />
        <line
          :x1="box.x + box.width / 2"
          :y1="box.y + box.width / 2 - 10"
          :x2="box.x + box.width / 2"
          :y2="box.y + box.width / 2 + 10"
        />
      </g>

      <g v-if="isFound && corners">
        <polygon
          :points="`${corners[0].x},${corners[0].y} ${corners[1].x},${corners[1].y} ${corners[2].x},${corners[2].y} ${corners[3].x},${corners[3].y}`"
          fill="rgba(16, 185, 129, 0.12)"
          stroke="#10b981"
          stroke-width="2.5"
          stroke-dasharray="4 3"
          stroke-linejoin="round"
        />

        <polygon
          v-if="innerQuad"
          :points="`${innerQuad[0]!.x},${innerQuad[0]!.y} ${innerQuad[1]!.x},${innerQuad[1]!.y} ${innerQuad[2]!.x},${innerQuad[2]!.y} ${innerQuad[3]!.x},${innerQuad[3]!.y}`"
          fill="rgba(16, 185, 129, 0.22)"
          stroke="#10b981"
          stroke-width="3.5"
          stroke-linejoin="round"
        />

        <g
          v-for="(p, idx) in corners"
          :key="idx"
          :transform="`translate(${p.x}, ${p.y})`"
        >
          <line x1="-10" y1="0" x2="10" y2="0" stroke="#171615" stroke-width="2.5" />
          <line x1="0" y1="-10" x2="0" y2="10" stroke="#171615" stroke-width="2.5" />

          <g v-if="isDonutMarker(idx)">
            <circle r="15" fill="#10b981" stroke="#171615" stroke-width="2.5" />
            <circle r="6.5" fill="#ffffff" stroke="#171615" stroke-width="1.5" />
          </g>
          <g v-else-if="isSquareMarker(idx)">
            <rect x="-15" y="-15" width="30" height="30" fill="#10b981" stroke="#171615" stroke-width="2.5" />
            <rect x="-5" y="-5" width="10" height="10" fill="#ffffff" />
          </g>
          <g v-else>
            <circle r="13" fill="#10b981" stroke="#171615" stroke-width="2.5" />
            <circle r="4" fill="#ffffff" />
          </g>
        </g>
      </g>
    </svg>

    <div class="absolute top-3 inset-x-0 flex flex-col items-center gap-1.5 px-4 pointer-events-none">
      <div
        v-if="statusLabel"
        class="bg-[#171615]/90 text-white text-xs px-3.5 py-1.5 rounded-full backdrop-blur-sm shadow-md flex items-center gap-2"
      >
        <span
          :class="[
            'w-2 h-2 rounded-full',
            isFound ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400',
          ]"
        />
        <span class="font-medium tracking-wide">{{ statusLabel }}</span>
      </div>

      <div v-if="hints.length > 0" class="flex flex-wrap justify-center gap-1.5 max-w-sm">
        <span
          v-for="(hint, idx) in hints"
          :key="idx"
          class="bg-amber-500/95 text-stone-950 font-semibold text-xs px-3 py-1 rounded-full shadow-md backdrop-blur-sm"
        >
          {{ hint }}
        </span>
      </div>
    </div>

    <div
      v-if="!isFound"
      class="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none"
    >
      <div class="bg-black/60 backdrop-blur-xs text-white/90 text-[11px] font-mono px-3 py-1 rounded-full border border-white/20">
        Align paper markers ○ ● ● ● with the 4 corner guides above
      </div>
    </div>
  </div>
</template>
