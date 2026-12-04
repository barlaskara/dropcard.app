<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { validateTextNoLinks, type AirNoteVisibilityDto } from "@dropnote/contracts";
import {
  Globe,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Users,
  WifiOff,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import DropAuthGate from "~/components/drawcode/DropAuthGate.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useGeolocation } from "~/composables/useGeolocation";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import LeafletMapCanvas, { type MapMarkerItem } from "~/features/map/LeafletMapCanvas.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Drop an AirNote — DropNote",
  description: "Pin a location-bound AirNote to your current GPS spot on dropnote.ch.",
});

const route = useRoute();
const backTo = computed(() => (route.query.from === "airnotes" ? "/airnotes" : "/"));
const backLabel = computed(() => (route.query.from === "airnotes" ? "AirNotes" : "Drop"));

const { authed, ready: authReady } = useAuthed();
const isOnline = useOnlineStatus();
const { requestLocation, status: geoStatus, error: geoError } = useGeolocation();

const coords = ref<{ lat: number; lng: number } | null>(null);
const body = ref("");
const placeLabel = ref("");
const visibility = ref<AirNoteVisibilityDto>("public");
const radiusM = ref<number>(100);
const expiresInDays = ref<number>(30);
const submitting = ref(false);
const error = ref<string | null>(null);

const RADIUS_PRESETS = [50, 100, 250, 500, 1000];
const EXPIRY_PRESETS = [7, 14, 30, 60, 90];

const VISIBILITY_OPTIONS: Array<{
  value: AirNoteVisibilityDto;
  label: string;
  desc: string;
  icon: typeof Globe;
}> = [
  { value: "public", label: "Public", desc: "Anyone walking inside radius", icon: Globe },
  { value: "friends", label: "Friends", desc: "Only saved DropNote contacts", icon: Users },
  { value: "private", label: "Just me", desc: "Personal geo-memo at this spot", icon: Lock },
];

const previewZoom = computed(() =>
  radiusM.value <= 100 ? 17 : radiusM.value <= 300 ? 16 : radiusM.value <= 600 ? 15 : 14,
);

const formattedRadius = computed(() =>
  radiusM.value >= 1000 ? "1.0 km" : `${radiusM.value} m`,
);

const previewMarkers = computed<MapMarkerItem[]>(() => {
  if (!coords.value) return [];
  return [
    {
      id: "draft-airnote",
      label: placeLabel.value.trim() || "Your AirNote",
      badgeText: formattedRadius.value,
      tone: "mine",
      lat: coords.value.lat,
      lng: coords.value.lng,
      radiusM: radiusM.value,
      active: true,
    },
  ];
});

async function detectLocation() {
  error.value = null;
  const detected = await requestLocation();
  if (!detected) {
    if (geoError.value) {
      error.value = geoError.value;
    }
    return;
  }
  coords.value = { lat: detected.lat, lng: detected.lng };
}

async function handleSubmit() {
  if (submitting.value) return;

  const trimmed = body.value.trim();
  if (!trimmed) {
    error.value = "Write a short message before dropping this AirNote.";
    return;
  }

  const linkCheck = validateTextNoLinks(trimmed);
  if (!linkCheck.ok) {
    error.value = linkCheck.message;
    return;
  }

  if (!isOnline.value) {
    error.value =
      "You are currently offline. Your draft stays ready on this screen — reconnect to drop this AirNote.";
    return;
  }

  if (!coords.value) {
    error.value = "Detect your GPS location before dropping an AirNote.";
    return;
  }

  submitting.value = true;
  error.value = null;
  try {
    const res = await apiClient.airnotes.create({
      body: trimmed,
      placeLabel: placeLabel.value.trim() || null,
      lat: coords.value.lat,
      lng: coords.value.lng,
      radiusM: radiusM.value,
      visibility: visibility.value,
      expiresInDays: expiresInDays.value,
    });
    toast.success(`AirNote dropped (${res.note.radiusM}m radius).`);
    await navigateTo("/airnotes?tab=mine");
  } catch (e: unknown) {
    error.value = sanitizeErrorMessage(e, "Could not drop AirNote.");
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  if (authed.value) {
    void detectLocation();
  }
});

watch(authed, (isAuthed) => {
  if (isAuthed && !coords.value) {
    void detectLocation();
  }
});
</script>

<template>
  <AppShell
    title="Drop an AirNote"
    subtitle="Pin a proximity-locked note to your GPS spot"
    :back="{ to: backTo, label: backLabel }"
  >
    <div v-if="!authReady" class="surface-card mx-auto max-w-md space-y-3 p-8 text-center">
      <div class="mx-auto size-10 animate-pulse rounded-2xl bg-primary/15" />
      <p class="text-xs text-muted-foreground">Checking your verification status…</p>
    </div>

    <DropAuthGate v-else-if="!authed" next-path="/drop/airnote" />

    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div class="space-y-4 lg:col-span-7">
        <div
          v-if="!isOnline"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            You&apos;re offline — your draft stays ready here, and you can publish this AirNote as
            soon as you reconnect.
          </p>
        </div>

        <form class="surface-card space-y-4 p-5" @submit.prevent="void handleSubmit()">
          <div class="space-y-1">
            <h2 class="font-display text-base font-bold text-foreground">Pin an AirNote</h2>
            <p class="text-xs text-muted-foreground">
              Stays hidden until someone physically steps inside your unlock radius.
            </p>
          </div>

          <div class="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs">
            <div class="flex min-w-0 items-center gap-2 text-muted-foreground">
              <MapPin class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span v-if="coords" class="truncate font-mono text-[11px] text-foreground tabular-nums">
                {{ coords.lat.toFixed(5) }}, {{ coords.lng.toFixed(5) }}
              </span>
              <span v-else class="text-amber-600 dark:text-amber-400">
                GPS location required to drop an AirNote.
              </span>
            </div>
            <button
              type="button"
              :disabled="geoStatus === 'locating'"
              class="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
              @click="void detectLocation()"
            >
              <LocateFixed
                :class="cn('size-3', geoStatus === 'locating' && 'animate-spin')"
                aria-hidden="true"
              />
              <span>{{ geoStatus === "locating" ? "Locating…" : "Refresh" }}</span>
            </button>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-foreground" for="airnote-body">
              Note message <span class="text-muted-foreground">(text only, max 500 chars)</span>
            </label>
            <textarea
              id="airnote-body"
              v-model="body"
              rows="4"
              maxlength="500"
              placeholder="Leave a thought, local tip, or shy hello tied strictly to this spot…"
              class="w-full rounded-xl border border-border bg-background p-3 text-sm outline-none focus-visible:border-ring"
              @input="error = null"
            />
            <p class="text-right font-mono text-[10px] text-muted-foreground tabular-nums">
              {{ body.length }} / 500
            </p>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-foreground" for="airnote-label">
              Spot or landmark hint
              <span class="text-muted-foreground">(optional, shown before unlock)</span>
            </label>
            <input
              id="airnote-label"
              v-model="placeLabel"
              maxlength="80"
              placeholder="e.g. Lindenhof bench, Café Barista window, Quad steps"
              class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
            />
          </div>

          <div class="space-y-1.5">
            <p class="text-xs font-semibold text-foreground">Who can unlock it?</p>
            <div class="grid grid-cols-3 gap-2">
              <button
                v-for="opt in VISIBILITY_OPTIONS"
                :key="opt.value"
                type="button"
                :class="
                  cn(
                    'theme-motion flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left',
                    visibility === opt.value
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
                  )
                "
                @click="visibility = opt.value"
              >
                <span class="inline-flex items-center gap-1 text-xs font-bold">
                  <component :is="opt.icon" class="size-3.5 text-primary" aria-hidden="true" />
                  {{ opt.label }}
                </span>
                <span class="text-[10px] leading-tight">{{ opt.desc }}</span>
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-foreground">Unlock radius</span>
              <span class="font-mono font-bold text-primary tabular-nums">
                {{ formattedRadius }}
              </span>
            </div>
            <input
              v-model.number="radiusM"
              type="range"
              min="25"
              max="1000"
              step="25"
              class="w-full accent-primary"
            />
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in RADIUS_PRESETS"
                :key="preset"
                type="button"
                :class="
                  cn(
                    'min-h-7 rounded-lg border px-2 text-[11px] font-semibold tabular-nums',
                    radiusM === preset
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-secondary/60 text-muted-foreground',
                  )
                "
                @click="radiusM = preset"
              >
                {{ preset >= 1000 ? "1 km" : `${preset}m` }}
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-foreground">Expires after</span>
              <span class="text-[11px] text-muted-foreground">Max 90 days · Renewable</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="d in EXPIRY_PRESETS"
                :key="d"
                type="button"
                :class="
                  cn(
                    'min-h-8 rounded-lg border px-2.5 text-xs font-semibold tabular-nums',
                    expiresInDays === d
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-secondary/60 text-muted-foreground',
                  )
                "
                @click="expiresInDays = d"
              >
                {{ d }}d
              </button>
            </div>
          </div>

          <div
            v-if="error"
            role="alert"
            class="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {{ error }}
          </div>

          <div class="flex gap-2 pt-2">
            <button
              type="submit"
              :disabled="!coords || !body.trim() || submitting"
              class="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
            >
              <Loader2 v-if="submitting" class="size-4 animate-spin" aria-hidden="true" />
              <span>{{ submitting ? "Dropping…" : "Drop AirNote Here" }}</span>
            </button>
            <NuxtLink
              :to="backTo"
              class="theme-motion inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
            >
              Cancel
            </NuxtLink>
          </div>
        </form>
      </div>

      <aside class="space-y-4 lg:col-span-5">
        <div class="surface-card space-y-3 p-4">
          <div class="space-y-0.5">
            <h3 class="font-display text-sm font-bold text-foreground">Drop zone preview</h3>
            <p class="text-[11px] text-muted-foreground">
              Live unlock circle centered on your detected GPS spot.
            </p>
          </div>

          <ClientOnly>
            <LeafletMapCanvas
              v-if="coords"
              :center="coords"
              :zoom="previewZoom"
              :markers="previewMarkers"
              :user-location="coords"
              selected-id="draft-airnote"
              height-class="h-56 sm:h-64"
            />
          </ClientOnly>

          <div
            v-if="!coords"
            class="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center"
          >
            <LocateFixed class="size-6 text-primary" aria-hidden="true" />
            <p class="text-xs font-semibold text-foreground">
              Location permission is needed to preview and pin your AirNote
            </p>
            <button
              type="button"
              :disabled="geoStatus === 'locating'"
              class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
              @click="void detectLocation()"
            >
              <Loader2
                v-if="geoStatus === 'locating'"
                class="size-3.5 animate-spin"
                aria-hidden="true"
              />
              <LocateFixed v-else class="size-3.5" aria-hidden="true" />
              <span>{{ geoStatus === "locating" ? "Detecting GPS…" : "Detect My Location" }}</span>
            </button>
          </div>
        </div>

        <div class="surface-card space-y-1.5 border-primary/25 bg-primary/5 p-4 text-xs">
          <p class="font-semibold text-foreground">How AirNotes unlock</p>
          <p class="leading-relaxed text-muted-foreground">
            Locked passersby only see distance, landmark hint, and drop zone on the map. The full
            note unlocks automatically once they walk inside your chosen radius.
          </p>
        </div>
      </aside>
    </div>
  </AppShell>
</template>
