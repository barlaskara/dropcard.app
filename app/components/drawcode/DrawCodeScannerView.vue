<script setup lang="ts">
import {
  CameraOff,
  Flashlight,
  FlipHorizontal,
  Loader2,
  X,
  Zap,
  ZoomIn,
} from "lucide-vue-next";
import DetectionOverlay from "~/components/drawcode/DetectionOverlay.vue";
import type { MarkerDetectionResult } from "@dropnote/vision-core";

const props = defineProps<{
  attachVideoRef: (el: HTMLVideoElement | null) => void;
  isActive: boolean;
  isLoading: boolean;
  isVideoReady: boolean;
  cameraError: boolean;
  cameraErrorMessage: string | null;
  detection: MarkerDetectionResult | null;
  videoWidth: number;
  videoHeight: number;
  statusLabel: string;
  hasMultipleCameras: boolean;
  hasTorch: boolean;
  isTorchOn: boolean;
  hasZoom: boolean;
  currentZoom: number;
  isAutoZoomEnabled: boolean;
  autoCaptureEnabled?: boolean;
  showCloseButton?: boolean;
  showAutoCaptureToggle?: boolean;
  cornerBadge?: string;
  showGuideMarkers?: boolean;
}>();

const emit = defineEmits<{
  retryCamera: [];
  closeCamera: [];
  switchCamera: [];
  toggleTorch: [];
  toggleAutoZoom: [];
  toggleAutoCapture: [];
}>();

function handleVideoRef(el: unknown) {
  props.attachVideoRef(el instanceof HTMLVideoElement ? el : null);
}
</script>

<template>
  <div class="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-border bg-black shadow-lift">
    <video
      :ref="handleVideoRef"
      playsinline
      muted
      autoplay
      class="h-full w-full object-cover"
    />

    <div
      v-if="cameraError"
      class="absolute inset-0 z-20 flex flex-col items-center justify-center space-y-3 bg-background/95 p-6 text-center"
    >
      <CameraOff class="size-8 text-destructive" aria-hidden="true" />
      <p class="max-w-xs text-xs text-muted-foreground">
        {{ cameraErrorMessage ?? "Camera permission unavailable." }}
      </p>
      <div class="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          class="min-h-10 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
          @click="emit('retryCamera')"
        >
          Retry Camera
        </button>
        <button
          v-if="showCloseButton"
          type="button"
          class="min-h-10 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground"
          @click="emit('closeCamera')"
        >
          Close
        </button>
        <slot name="upload-fallback" />
      </div>
    </div>

    <div
      v-else-if="isLoading || !isVideoReady"
      class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 text-white"
    >
      <Loader2 class="size-6 animate-spin text-amber-400" aria-hidden="true" />
      <span class="text-xs text-zinc-300">Starting camera…</span>
    </div>

    <DetectionOverlay
      v-else
      :detection="detection"
      :video-width="videoWidth || 640"
      :video-height="videoHeight || 480"
      :status-label="statusLabel"
      :show-guide-markers="showGuideMarkers"
    />

    <template v-if="isActive && !cameraError">
      <div v-if="showCloseButton" class="absolute top-3 left-3 z-10">
        <button
          type="button"
          class="flex items-center gap-1 rounded-xl bg-black/70 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/85"
          title="Close Camera"
          @click="emit('closeCamera')"
        >
          <X class="size-3.5" aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <div class="absolute top-3 right-3 z-10 flex items-center gap-1.5">
        <button
          v-if="showAutoCaptureToggle"
          type="button"
          :class="[
            'flex items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-bold backdrop-blur-md transition-colors',
            autoCaptureEnabled
              ? 'bg-emerald-500 text-zinc-950'
              : 'bg-black/65 text-white/85 hover:bg-black/85',
          ]"
          :title="autoCaptureEnabled ? 'Auto-capture enabled' : 'Manual capture mode'"
          @click="emit('toggleAutoCapture')"
        >
          <Zap class="size-3" aria-hidden="true" />
          <span>{{ autoCaptureEnabled ? "Auto" : "Manual" }}</span>
        </button>

        <button
          v-if="hasTorch"
          type="button"
          :class="[
            'rounded-xl p-2 backdrop-blur-md transition-colors',
            isTorchOn
              ? 'bg-amber-400 text-zinc-950'
              : 'bg-black/65 text-white hover:bg-black/85',
          ]"
          title="Toggle Torch"
          aria-label="Toggle flashlight"
          @click="emit('toggleTorch')"
        >
          <Flashlight class="size-4" aria-hidden="true" />
        </button>

        <button
          v-if="hasMultipleCameras"
          type="button"
          class="rounded-xl bg-black/65 p-2 text-white backdrop-blur-md transition-colors hover:bg-black/85"
          title="Switch Camera"
          aria-label="Switch camera"
          @click="emit('switchCamera')"
        >
          <FlipHorizontal class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div v-if="hasZoom" class="absolute bottom-3 left-3 z-10">
        <button
          type="button"
          :class="[
            'flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold backdrop-blur-md transition-colors',
            isAutoZoomEnabled ? 'bg-amber-400 text-zinc-950' : 'bg-black/65 text-white hover:bg-black/85',
          ]"
          :title="isAutoZoomEnabled ? 'Auto zoom ON — tap to disable' : 'Auto zoom OFF — tap to enable'"
          @click="emit('toggleAutoZoom')"
        >
          <ZoomIn class="size-3" aria-hidden="true" />
          <span>{{ currentZoom.toFixed(1) }}x</span>
          <span :class="isAutoZoomEnabled ? 'text-zinc-900' : 'text-white/60'">
            {{ isAutoZoomEnabled ? "Auto" : "Manual" }}
          </span>
        </button>
      </div>

      <div
        v-if="cornerBadge"
        class="absolute right-3 bottom-3 z-10 rounded-lg border border-white/15 bg-black/75 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-400 backdrop-blur-md tabular-nums"
      >
        {{ cornerBadge }}
      </div>
    </template>
  </div>
</template>
