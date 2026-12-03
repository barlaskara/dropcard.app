<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useTheme } from "~/composables/useTheme";

export interface MapMarkerItem {
  id: string;
  label: string;
  sublabel?: string;
  count?: number;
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
  }>(),
  {
    zoom: 14,
    userLocation: null,
    selectedId: null,
    heightClass: "h-72 sm:h-80",
  },
);

const emit = defineEmits<{
  selectMarker: [id: string];
}>();

const mapContainerRef = ref<HTMLElement | null>(null);
const { theme } = useTheme();

let L: typeof import("leaflet") | null = null;
let map: import("leaflet").Map | null = null;
let tileLayer: import("leaflet").TileLayer | null = null;
let markersLayer: import("leaflet").LayerGroup | null = null;
let userLayer: import("leaflet").LayerGroup | null = null;

function isDarkTheme(): boolean {
  if (typeof document !== "undefined") {
    return document.documentElement.classList.contains("dark");
  }
  return theme.value === "night";
}

function tileUrlForTheme(): string {
  return isDarkTheme()
    ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
    : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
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
    if (item.radiusM && item.radiusM > 0) {
      L.circle([item.lat, item.lng], {
        radius: item.radiusM,
        color: props.selectedId === item.id ? "#f97316" : "#fb923c",
        weight: props.selectedId === item.id ? 2 : 1,
        fillColor: "#f97316",
        fillOpacity: props.selectedId === item.id ? 0.16 : 0.08,
      }).addTo(markersLayer);
    }

    const isSelected = props.selectedId === item.id;
    const badgeCount = item.count !== undefined ? `${item.count} live` : "";
    const html = `
      <div style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.22);border:1.5px solid ${
        isSelected ? "#f97316" : "rgba(255,255,255,0.85)"
      };background:${isSelected ? "#f97316" : "#18181b"};color:#ffffff;">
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
    marker.on("click", () => emit("selectMarker", item.id));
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

  tileLayer = L.tileLayer(tileUrlForTheme(), {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap &copy; CARTO",
  }).addTo(map);

  markersLayer = L.layerGroup().addTo(map);
  userLayer = L.layerGroup().addTo(map);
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

watch(theme, () => {
  if (tileLayer) {
    tileLayer.setUrl(tileUrlForTheme());
  }
});

onUnmounted(() => {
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
    ref="mapContainerRef"
    :class="['w-full overflow-hidden rounded-2xl border border-border bg-secondary/40', heightClass]"
  />
</template>

<style scoped>
:deep(.dn-leaflet-pill) {
  background: transparent;
  border: 0;
}
</style>
