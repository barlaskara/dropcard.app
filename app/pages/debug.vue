<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import {
  Bug,
  Camera,
  Flashlight,
  CheckCircle2,
  AlertTriangle,
  Pause,
  Play,
  Upload,
  FlipHorizontal,
} from "lucide-vue-next";
import { useCamera } from "~/composables/useCamera";
import { useVisionWorker } from "~/composables/useVisionWorker";
import { useVisionLoop } from "~/composables/useVisionLoop";
import { loadImageFileAsImageData } from "~~/shared/drawcode/imageFile";
import DetectionOverlay from "~/components/drawcode/DetectionOverlay.vue";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import type { MarkerDetectionResult, NormalizationResult, GridSize } from "~~/shared/drawcode";

useSeoMeta({
  title: "DropNote · DrawCode Vision Lab",
  description:
    "Marker diagnostic lab, OpenCV pipeline telemetry, and multi-resolution skeleton inspector.",
  robots: "noindex",
});

const {
  videoRef,
  attachVideoRef,
  isActive,
  isLoading: isCameraLoading,
  isVideoReady,
  hasMultipleCameras,
  switchCamera,
  hasTorch,
  isTorchOn,
  startCamera,
  stopCamera,
  toggleTorch,
  grabFrame,
} = useCamera();

const { isReady: isWorkerReady, initWorker, processFrame, workerLatency } = useVisionWorker();

const gridSize = ref<GridSize>(64);
const detection = ref<MarkerDetectionResult | null>(null);
const normalization = ref<NormalizationResult | null>(null);
const fps = ref(0);
const isPaused = ref(false);
const staticImageSrc = ref<string | null>(null);
const isInspectingFile = ref(false);

const fileInputRef = ref<HTMLInputElement | null>(null);
let lastFrameTime = 0;
let frameCount = 0;

onMounted(() => {
  lastFrameTime = performance.now();
  initWorker();
});

onUnmounted(() => {
  stopCamera();
});

const { videoDims } = useVisionLoop({
  enabled: () => isActive.value && !isPaused.value,
  isVideoReady,
  isWorkerReady,
  videoRef,
  grabFrame,
  intervalMs: 60,
  onFrame: async (frame, { isStale }) => {
    const res = await processFrame(frame, true, true, gridSize.value);
    if (isStale() || !res) return;
    detection.value = res.detection;
    if (res.normalization) normalization.value = res.normalization;

    frameCount++;
    const now = performance.now();
    if (now - lastFrameTime >= 1000) {
      fps.value = frameCount;
      frameCount = 0;
      lastFrameTime = now;
    }
  },
});

async function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  isInspectingFile.value = true;
  try {
    const { imageData, dataUrl } = await loadImageFileAsImageData(file, true);
    if (isActive.value) stopCamera();
    if (dataUrl) staticImageSrc.value = dataUrl;
    videoDims.value = { width: imageData.width, height: imageData.height };

    const res = await processFrame(imageData, true, false, gridSize.value);
    if (res) {
      detection.value = res.detection;
      if (res.normalization) normalization.value = res.normalization;
    }
  } catch (err) {
    console.warn("File upload inspect error:", err);
  } finally {
    isInspectingFile.value = false;
    input.value = "";
  }
}

async function handleToggleCamera() {
  if (isActive.value) {
    stopCamera();
  } else {
    staticImageSrc.value = null;
    await startCamera();
  }
}
</script>

<template>
  <div class="max-w-2xl mx-auto px-5 pt-5 pb-24 space-y-6">
    <div class="flex items-center">
      <BackButton label="Back" fallback="/" />
    </div>
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          <Bug class="size-5 text-emerald-400" />
          <h1 class="text-xl sm:text-2xl font-extrabold text-ink tracking-tight font-display">
            Vision Diagnostic Lab
          </h1>
        </div>
        <p class="text-xs text-ink-muted">
          OpenCV marker tracking, telemetry ({{ gridSize }}×{{ gridSize }}), and skeleton inspection
        </p>
      </div>

      <div class="flex items-center gap-2">
        <div class="flex items-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
          <button
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-xs font-bold transition-all',
              gridSize === 64 ? 'bg-flare text-night shadow' : 'text-ink-muted hover:text-ink',
            ]"
            @click="gridSize = 64"
          >
            64×64
          </button>
          <button
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1',
              gridSize === 128 ? 'bg-flare text-night shadow' : 'text-ink-muted hover:text-ink',
            ]"
            @click="gridSize = 128"
          >
            <span>128×128</span>
            <span class="text-[9px] px-1 py-0.2 rounded font-mono bg-emerald-500 text-night font-bold">
              HD
            </span>
          </button>
        </div>

        <button
          v-if="isActive && hasTorch"
          type="button"
          :class="[
            'p-2 rounded-xl ring-1 ring-white/10 transition-colors',
            isTorchOn ? 'bg-amber-400 text-night' : 'bg-white/5 text-ink-muted',
          ]"
          title="Toggle Torch"
          @click="void toggleTorch()"
        >
          <Flashlight class="size-4" />
        </button>

        <button
          v-if="isActive && hasMultipleCameras"
          type="button"
          class="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink transition-colors"
          title="Switch Camera"
          @click="void switchCamera()"
        >
          <FlipHorizontal class="size-4" />
        </button>

        <button
          v-if="isActive"
          type="button"
          class="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink"
          :title="isPaused ? 'Resume' : 'Pause'"
          @click="isPaused = !isPaused"
        >
          <Play v-if="isPaused" class="size-4" />
          <Pause v-else class="size-4" />
        </button>

        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          class="hidden"
          @change="handleFileUpload"
        />

        <button
          type="button"
          :disabled="isInspectingFile"
          class="p-2 rounded-xl bg-white/5 ring-1 ring-white/10 text-ink-muted hover:text-ink transition-colors"
          title="Upload photo to inspect"
          @click="fileInputRef?.click()"
        >
          <Upload class="size-4" />
        </button>

        <button
          type="button"
          :disabled="isCameraLoading"
          :class="[
            'px-3 py-2 rounded-xl text-xs font-bold font-display flex items-center gap-1.5 transition-all',
            isActive
              ? 'bg-red-500/20 text-red-300 border border-red-500/30'
              : 'bg-flare text-night',
          ]"
          @click="handleToggleCamera"
        >
          <Camera class="size-3.5" />
          <span>{{ isActive ? "Stop" : "Start" }}</span>
        </button>
      </div>
    </div>

    <div class="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-black border border-white/20 shadow-2xl">
      <img
        v-if="staticImageSrc"
        :src="staticImageSrc"
        alt="Diagnostic input"
        class="w-full h-full object-contain"
      />
      <video
        v-else
        :ref="attachVideoRef"
        playsinline
        muted
        autoplay
        class="w-full h-full object-cover"
      />

      <DetectionOverlay
        :detection="detection"
        :video-width="videoDims.width || 640"
        :video-height="videoDims.height || 480"
        :status-label="
          detection?.found
            ? 'Markers locked (○ Donut TL + 3 ●)'
            : 'Align drawing in view with Donut Top-Left'
        "
      />

      <div class="absolute bottom-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-[11px] font-mono text-ink-dim z-10">
        <span>
          FPS: <strong class="text-emerald-400">{{ fps }}</strong>
        </span>
        <span>•</span>
        <span>
          Latency: <strong class="text-flare">{{ workerLatency }}ms</strong>
        </span>
        <span>•</span>
        <span>
          Worker:
          <strong :class="isWorkerReady ? 'text-emerald-400' : 'text-amber-400'">
            {{ isWorkerReady ? "Ready" : "Loading" }}
          </strong>
        </span>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div class="bg-embers ring-1 ring-white/10 rounded-2xl p-4 space-y-3">
        <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-muted">
          <span>Marker Geometry</span>
          <span v-if="detection?.found" class="text-emerald-400 flex items-center gap-1">
            <CheckCircle2 class="size-3.5" /> Found
          </span>
          <span v-else class="text-ink-dim flex items-center gap-1">
            <AlertTriangle class="size-3.5" /> Searching
          </span>
        </div>

        <dl class="grid grid-cols-2 gap-2 text-xs">
          <div>
            <dt class="text-ink-dim text-[10px]">Confidence:</dt>
            <dd class="font-mono font-bold text-ink">
              {{ detection ? `${Math.round(detection.confidence * 100)}%` : "N/A" }}
            </dd>
          </div>
          <div>
            <dt class="text-ink-dim text-[10px]">Sharpness (Var):</dt>
            <dd class="font-mono font-bold text-ink">
              {{ detection ? Math.round(detection.sharpness) : "N/A" }}
            </dd>
          </div>
          <div>
            <dt class="text-ink-dim text-[10px]">Brightness:</dt>
            <dd class="font-mono font-bold text-ink">
              {{ detection ? Math.round(detection.brightness) : "N/A" }}
            </dd>
          </div>
          <div>
            <dt class="text-ink-dim text-[10px]">Orientation:</dt>
            <dd class="font-mono font-bold text-emerald-400">
              {{ detection?.orientationUncertain ? "Uncertain" : "Resolved (Donut TL)" }}
            </dd>
          </div>
        </dl>

        <div
          v-if="detection?.hints && detection.hints.length > 0"
          class="p-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300"
        >
          {{ detection.hints.join(" • ") }}
        </div>

        <div
          v-if="detection?.diagnostics && !detection.found"
          class="p-2.5 bg-purple-500/10 border border-purple-500/20 rounded-xl text-[11px] text-purple-300 font-mono space-y-1"
        >
          <div class="flex items-center justify-between">
            <span class="text-purple-200 font-bold">Stage: {{ detection.diagnostics.stage }}</span>
            <span class="text-[10px] text-purple-400">
              Cands: {{ detection.diagnostics.candidatesCount }} | Quads: {{ detection.diagnostics.quadsEvaluated }}
            </span>
          </div>
          <div v-if="detection.diagnostics.rejectionReason" class="text-[10px] text-purple-200/80 leading-relaxed">
            {{ detection.diagnostics.rejectionReason }}
          </div>
        </div>
      </div>

      <div class="bg-embers ring-1 ring-white/10 rounded-2xl p-4 space-y-3">
        <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-muted">
          <span>Normalized Skeleton</span>
          <span class="font-mono text-flare font-bold">{{ gridSize }}×{{ gridSize }}</span>
        </div>

        <div class="flex items-center gap-4">
          <div class="shrink-0 p-1 bg-white rounded-xl shadow">
            <BitmapCanvas
              v-if="normalization?.unpacked"
              :bitmap="normalization.unpacked"
              :grid-size="gridSize"
              :size="96"
              :show-border="false"
            />
            <div
              v-else
              class="size-24 flex items-center justify-center text-[10px] text-stone-400 font-mono"
            >
              No Skeleton
            </div>
          </div>

          <dl class="text-xs space-y-1">
            <div>
              <dt class="text-ink-dim text-[10px]">Status:</dt>
              <dd class="font-mono font-bold text-ink">
                {{
                  normalization?.success
                    ? "Normalized"
                    : normalization?.error || "Waiting for markers"
                }}
              </dd>
            </div>
            <div>
              <dt class="text-ink-dim text-[10px]">Ink Ratio:</dt>
              <dd class="font-mono font-bold text-emerald-400">
                {{ normalization?.inkRatio ? `${(normalization.inkRatio * 100).toFixed(1)}%` : "0%" }}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  </div>
</template>
