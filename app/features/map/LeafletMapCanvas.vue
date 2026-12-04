<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useRuntimeConfig } from "#imports";
import { resolveMapTileConfig, type ResolvedMapTileConfig } from "./tileConfig";

export interface MapMarkerItem {
  id: string;
  label: string;
  sublabel?: string;
  count?: number;
  badgeText?: string;
  tone?: "default" | "unlocked" | "locked" | "mine";
  lat: number;
  lng: number;
  radiusM?: number;
  active?: boolean;
}

const props = withDefaults(
  defineProps<{
    center: { lat: number; lng: number };
    zoom?: number;
    markers: MapMarkerItem[];
    userLocation?: { lat: number; lng: number } | null;
    selectedId?: string | null;
    heightClass?: string;
    interactivePin?: boolean;
  }>(),
  {
    zoom: 14,
    userLocation: null,
    selectedId: null,
    heightClass: "h-72 sm:h-80",
    interactivePin: false,
  },
);

const emit = defineEmits<{
  selectMarker: [id: string];
  pickLocation: [coords: { lat: number; lng: number }];
}>();

const mapContainerRef = ref<HTMLElement | null>(null);
const tileLoadError = ref(false);
const runtimeConfig = useRuntimeConfig();

let L: typeof import("leaflet") | null = null;
let map: import("leaflet").Map | null = null;
let tileLayer: import("leaflet").TileLayer | null = null;
let markersLayer: import("leaflet").LayerGroup | null = null;
let userLayer: import("leaflet").LayerGroup | null = null;
let resizeObserver: ResizeObserver | null = null;
let loadedAnyTile = false;
let tileErrorCount = 0;

function currentTileConfig(): ResolvedMapTileConfig {
  const pub = runtimeConfig.public;
  return resolveMapTileConfig({
    provider: String(pub.mapProvider || ""),
    apiKey: String(pub.mapApiKey || ""),
    tileUrl: String(pub.mapTileUrl || ""),
    attribution: String(pub.mapAttribution || ""),
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderLayers() {
  if (!L || !map || !markersLayer || !userLayer) return;

  markersLayer.clearLayers();
  userLayer.clearLayers();

  if (props.userLocation) {
    L.circleMarker([props.userLocation.lat, props.userLocation.lng], {
      radius: 7,
      color: "#ffffff",
      weight: 2,
      fillColor: "#3b82f6",
      fillOpacity: 1,
    }).addTo(userLayer);
  }

  for (const item of props.markers) {
    const isSelected = props.selectedId === item.id;
    const tone = item.tone ?? "default";
    const circleColor = isSelected
      ? "#f97316"
      : tone === "unlocked"
        ? "#10b981"
        : tone === "locked"
          ? "#64748b"
          : "#fb923c";
    const circleFill =
      tone === "unlocked" && !isSelected
        ? "#10b981"
        : tone === "locked" && !isSelected
          ? "#64748b"
          : "#f97316";

    if (item.radiusM && item.radiusM > 0) {
      L.circle([item.lat, item.lng], {
        radius: item.radiusM,
        color: circleColor,
        weight: isSelected ? 2.5 : tone === "locked" ? 1.5 : 1.25,
        dashArray: tone === "locked" ? "5 5" : undefined,
        fillColor: circleFill,
        fillOpacity: isSelected ? 0.18 : tone === "locked" ? 0.06 : 0.12,
        interactive: false,
      }).addTo(markersLayer);
    }

    const badgeCount =
      item.badgeText ?? (item.count !== undefined ? `${item.count} live` : "");
    const pillBg = isSelected
      ? "#f97316"
      : tone === "unlocked"
        ? "#065f46"
        : tone === "locked"
          ? "#334155"
          : "#18181b";
    const pillBorder = isSelected
      ? "#f97316"
      : tone === "unlocked"
        ? "#34d399"
        : "rgba(255,255,255,0.85)";
    const html = `
      <div style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.22);border:1.5px solid ${pillBorder};background:${pillBg};color:#ffffff;">
        <span>${escapeHtml(item.label.slice(0, 18))}</span>
        ${
          badgeCount
            ? `<span style="padding:1px 5px;border-radius:9999px;background:rgba(255,255,255,0.18);font-variant-numeric:tabular-nums;">${escapeHtml(
                badgeCount,
              )}</span>`
            : ""
        }
      </div>
    `;

    const icon = L.divIcon({
      className: "dn-leaflet-pill",
      html,
      iconSize: [0, 0],
      iconAnchor: [40, 14],
    });

    const marker = L.marker([item.lat, item.lng], { icon }).addTo(markersLayer);
    marker.on("click", (e) => {
      if (L) L.DomEvent.stopPropagation(e);
      if (props.interactivePin) {
        emit("pickLocation", { lat: e.latlng.lat, lng: e.latlng.lng });
      } else {
        emit("selectMarker", item.id);
      }
    });
  }
}

onMounted(async () => {
  if (typeof window === "undefined" || !mapContainerRef.value) return;

  const [leafletMod] = await Promise.all([
    import("leaflet"),
    import("leaflet/dist/leaflet.css"),
  ]);
  L = leafletMod.default ?? leafletMod;
  if (!mapContainerRef.value) return;

  map = L.map(mapContainerRef.value, {
    center: [props.center.lat, props.center.lng],
    zoom: props.zoom,
    zoomControl: true,
    attributionControl: true,
  });

  const tileCfg = currentTileConfig();
  tileLayer = L.tileLayer(tileCfg.url, {
    maxZoom: tileCfg.maxZoom,
    attribution: tileCfg.attribution,
    ...(tileCfg.subdomains ? { subdomains: tileCfg.subdomains } : {}),
  }).addTo(map);

  tileLayer.on("tileload", () => {
    loadedAnyTile = true;
    tileErrorCount = 0;
    tileLoadError.value = false;
  });

  tileLayer.on("tileerror", () => {
    tileErrorCount += 1;
    if (!loadedAnyTile && tileErrorCount >= 3) {
      tileLoadError.value = true;
    }
  });

  markersLayer = L.layerGroup().addTo(map);
  userLayer = L.layerGroup().addTo(map);
  map.on("click", (e) => {
    if (props.interactivePin) {
      emit("pickLocation", { lat: e.latlng.lat, lng: e.latlng.lng });
    }
  });
  if (typeof ResizeObserver !== "undefined" && mapContainerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      map?.invalidateSize({ animate: false });
    });
    resizeObserver.observe(mapContainerRef.value);
  }
  renderLayers();
});

watch(
  () => [props.center.lat, props.center.lng, props.zoom] as const,
  ([lat, lng, zoom]) => {
    if (map) {
      map.setView([lat, lng], zoom, { animate: true });
    }
  },
);

watch(
  () => [props.markers, props.userLocation, props.selectedId],
  () => renderLayers(),
  { deep: true },
);

onUnmounted(() => {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (map) {
    map.remove();
    map = null;
  }
  tileLayer = null;
  markersLayer = null;
  userLayer = null;
});
</script>

<template>
  <div
    :class="[
      'relative isolate z-0 w-full overflow-hidden rounded-2xl border border-border bg-secondary/40',
      heightClass,
      interactivePin && 'dn-map-interactive-pin',
    ]"
  >
    <div
      ref="mapContainerRef"
      class="h-full w-full bg-[#f4f1ea]"
    />
    <div
      v-if="tileLoadError"
      role="status"
      class="pointer-events-none absolute inset-x-3 bottom-3 z-[500] rounded-xl border border-amber-500/40 bg-background/90 px-3 py-1.5 text-[11px] font-medium text-foreground shadow-sm backdrop-blur"
    >
      Map tiles could not load — check NUXT_PUBLIC_MAP_PROVIDER / NUXT_PUBLIC_MAP_API_KEY.
    </div>
  </div>
</template>

<style scoped>
:deep(.dn-leaflet-pill) {
  background: transparent;
  border: 0;
}

.dn-map-interactive-pin :deep(.leaflet-container) {
  cursor: crosshair;
}
</style>
