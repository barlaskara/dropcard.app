<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import QRCode from "qrcode";
import {
  ChevronDown,
  ChevronUp,
  CircleDot,
  Download,
  FileDown,
  FileText,
  FileUp,
  Globe,
  Languages,
  Loader2,
  Palette,
  Printer,
  QrCode,
  RotateCcw,
  Type,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import CardFieldsManager from "~/features/print-kit/CardFieldsManager.vue";
import FlyerFieldsManager from "~/features/print-kit/FlyerFieldsManager.vue";
import PrintableDropCodeSheet from "~/features/print-kit/PrintableDropCodeSheet.vue";
import PrintableFlyerSheet from "~/features/print-kit/PrintableFlyerSheet.vue";
import {
  applyDefaultsPreservingCustom,
  clearStoredPrintKitConfig,
  loadStoredPrintKitConfig,
  parsePrintKitConfig,
  saveStoredPrintKitConfig,
  serializePrintKitConfig,
  type PrintKitConfig,
} from "~/features/print-kit/config";
import { exportDropCodeCardsPdf, exportFlyerPdf } from "~/features/print-kit/printPdf";
import {
  DEFAULT_DROPNOTE_ORIGIN,
  FRONT_QR_DEFAULT_MM,
  FRONT_QR_MAX_MM,
  FRONT_QR_MIN_MM,
  PRINT_LOCALES,
  clampFrontQrSizeMm,
  createDefaultCardCopy,
  createDefaultCardVisibility,
  createDefaultFlyerCopy,
  createDefaultFlyerVisibility,
  createDefaultSheetCopy,
  isValidWebsiteUrl,
  normalizeHostLabel,
  normalizeWebsiteUrl,
  type CardColorMode,
  type CardSideMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type FlyerCopy,
  type FlyerVisibility,
  type OriginMode,
  type PrintLocale,
  type PrintTab,
  type TextScale,
} from "~/features/print-kit/types";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Print Kit — DropNote",
  description:
    "Design, customize, and export A4 Mini Tarot (45 × 75 mm) DropCode cards and promotional flyers for dropnote.ch.",
  ogTitle: "DropNote Print Kit",
  ogDescription:
    "Printable A4 Mini Tarot DropCode cards and promotional flyers for DropNote.",
});

const route = useRoute();

const initialVenue = computed(() =>
  typeof route.query.venue === "string" ? route.query.venue.trim() : "",
);
const initialPerk = computed(() =>
  typeof route.query.perk === "string" ? route.query.perk.trim() : "",
);
const initialVenueTag = computed(() => {
  if (initialVenue.value && initialPerk.value) {
    return `${initialVenue.value} · ${initialPerk.value}`;
  }
  return initialVenue.value || initialPerk.value || "";
});

const backLink = computed(() => {
  if (route.query.from === "host" || initialVenue.value) {
    return { to: "/host", label: "Host" };
  }
  return { to: "/", label: "Drop" };
});

const hydrated = ref(false);
const locale = ref<PrintLocale>("en");
const tab = ref<PrintTab>("cards");
const originMode = ref<OriginMode>("domain");
const browserOrigin = ref(DEFAULT_DROPNOTE_ORIGIN);
const customWebsiteUrl = ref(DEFAULT_DROPNOTE_ORIGIN);
const colorMode = ref<CardColorMode>("ink-saver");
const textScale = ref<TextScale>("standard");

// DropCode Mini Tarot card options
const sideMode = ref<CardSideMode>("both");
const cardCount = ref<number>(12);
const frontQrSizeMm = ref<number>(FRONT_QR_DEFAULT_MM);
const cardVisibility = ref<CardVisibility>(createDefaultCardVisibility());
const showCardEditor = ref(false);

// Flyer options
const flyerVisibility = ref<FlyerVisibility>(createDefaultFlyerVisibility());
const showFlyerEditor = ref(false);

const exportingPdf = ref(false);
const qrDataUrl = ref<string | null>(null);
const jsonInputRef = ref<HTMLInputElement | null>(null);

const customUrlValid = computed(() => isValidWebsiteUrl(customWebsiteUrl.value));

const websiteUrl = computed(() => {
  if (originMode.value === "domain") return DEFAULT_DROPNOTE_ORIGIN;
  if (originMode.value === "preview") return browserOrigin.value;
  return normalizeWebsiteUrl(customWebsiteUrl.value, DEFAULT_DROPNOTE_ORIGIN);
});
const hostLabel = computed(() => normalizeHostLabel(websiteUrl.value));

const sheetCopy = computed(() => createDefaultSheetCopy(locale.value));
const cardCopy = ref<DropCodeCardCopy>(
  createDefaultCardCopy(hostLabel.value, initialVenueTag.value, locale.value),
);
const flyerCopy = ref<FlyerCopy>(
  createDefaultFlyerCopy(hostLabel.value, initialVenue.value, locale.value),
);

const activeCardFieldsCount = computed(() => {
  const v = cardVisibility.value;
  return [
    v.frontHeadline,
    v.frontChatIdBox,
    v.hostUrl,
    v.frontSubline,
    v.frontQr,
    v.flipArrow,
    v.backNotice,
    v.receiverSection,
    v.senderSection,
    v.ageBox,
    v.safetyBox,
    v.footerNote,
  ].filter(Boolean).length;
});

function buildCurrentConfig(): PrintKitConfig {
  return {
    version: 1,
    locale: locale.value,
    tab: tab.value,
    originMode: originMode.value,
    customWebsiteUrl: customWebsiteUrl.value,
    colorMode: colorMode.value,
    textScale: textScale.value,
    sideMode: sideMode.value,
    cardCount: cardCount.value,
    frontQrSizeMm: clampFrontQrSizeMm(frontQrSizeMm.value),
    cardVisibility: { ...cardVisibility.value },
    flyerVisibility: { ...flyerVisibility.value },
    cardCopy: { ...cardCopy.value },
    flyerCopy: { ...flyerCopy.value },
  };
}

function applyConfig(cfg: PrintKitConfig) {
  locale.value = cfg.locale;
  tab.value = cfg.tab;
  originMode.value = cfg.originMode;
  customWebsiteUrl.value = cfg.customWebsiteUrl;
  colorMode.value = cfg.colorMode;
  textScale.value = cfg.textScale;
  sideMode.value = cfg.sideMode;
  cardCount.value = cfg.cardCount;
  frontQrSizeMm.value = clampFrontQrSizeMm(cfg.frontQrSizeMm);
  cardVisibility.value = { ...cfg.cardVisibility };
  flyerVisibility.value = { ...cfg.flyerVisibility };
  cardCopy.value = { ...cfg.cardCopy };
  flyerCopy.value = { ...cfg.flyerCopy };
}

onMounted(() => {
  browserOrigin.value = window.location.origin;
  const stored = loadStoredPrintKitConfig();
  if (stored) {
    applyConfig(stored);
  }
  if (initialVenueTag.value) {
    cardCopy.value.venueTag = initialVenueTag.value;
  }
  if (initialVenue.value) {
    flyerCopy.value.venueLine = initialVenue.value;
  }
  hydrated.value = true;
});

watch(
  [
    hydrated,
    locale,
    tab,
    originMode,
    customWebsiteUrl,
    colorMode,
    textScale,
    sideMode,
    cardCount,
    frontQrSizeMm,
    cardVisibility,
    flyerVisibility,
    cardCopy,
    flyerCopy,
  ],
  () => {
    if (!hydrated.value) return;
    saveStoredPrintKitConfig(buildCurrentConfig());
  },
  { deep: true },
);

watch(
  [hydrated, websiteUrl],
  ([isHydrated, url], _prev, onCleanup) => {
    if (!isHydrated || typeof window === "undefined") return;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    QRCode.toDataURL(url, {
      margin: 1,
      width: 384,
      errorCorrectionLevel: "M",
      color: { dark: "#09090b", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (!cancelled) qrDataUrl.value = dataUrl;
      })
      .catch(() => {
        if (!cancelled) qrDataUrl.value = null;
      });
  },
  { immediate: true },
);

// Keep host domain updated inside copy fields when switching URL unless customized
watch(hostLabel, (nextHost, prevHost) => {
  if (!hydrated.value || nextHost === prevHost) return;
  const prevCardDefaults = createDefaultCardCopy(
    prevHost,
    cardCopy.value.venueTag,
    locale.value,
  );
  const nextCardDefaults = createDefaultCardCopy(
    nextHost,
    cardCopy.value.venueTag,
    locale.value,
  );
  cardCopy.value = applyDefaultsPreservingCustom(
    cardCopy.value,
    prevCardDefaults,
    nextCardDefaults,
  ).next;

  const prevFlyerDefaults = createDefaultFlyerCopy(
    prevHost,
    flyerCopy.value.venueLine,
    locale.value,
  );
  const nextFlyerDefaults = createDefaultFlyerCopy(
    nextHost,
    flyerCopy.value.venueLine,
    locale.value,
  );
  flyerCopy.value = applyDefaultsPreservingCustom(
    flyerCopy.value,
    prevFlyerDefaults,
    nextFlyerDefaults,
  ).next;
});

// Sync batch count options sensibly when toggling between Foldable (6/page) and Duplex (12/page)
const countChoices = computed(() =>
  sideMode.value === "foldable" ? ([2, 4, 6] as const) : ([4, 8, 12] as const),
);

watch(sideMode, (mode) => {
  if (mode === "foldable" && cardCount.value > 6) {
    cardCount.value = 6;
  } else if (mode !== "foldable" && ![4, 8, 12].includes(cardCount.value)) {
    cardCount.value = 12;
  }
});

function switchLocale(nextLocale: PrintLocale) {
  if (nextLocale === locale.value) return;
  const prevLocale = locale.value;
  const prevCardDefaults = createDefaultCardCopy(
    hostLabel.value,
    cardCopy.value.venueTag,
    prevLocale,
  );
  const nextCardDefaults = createDefaultCardCopy(
    hostLabel.value,
    cardCopy.value.venueTag,
    nextLocale,
  );
  const cardMerged = applyDefaultsPreservingCustom(
    cardCopy.value,
    prevCardDefaults,
    nextCardDefaults,
  );

  const prevFlyerDefaults = createDefaultFlyerCopy(
    hostLabel.value,
    flyerCopy.value.venueLine,
    prevLocale,
  );
  const nextFlyerDefaults = createDefaultFlyerCopy(
    hostLabel.value,
    flyerCopy.value.venueLine,
    nextLocale,
  );
  const flyerMerged = applyDefaultsPreservingCustom(
    flyerCopy.value,
    prevFlyerDefaults,
    nextFlyerDefaults,
  );

  locale.value = nextLocale;
  cardCopy.value = cardMerged.next;
  flyerCopy.value = flyerMerged.next;

  const keptCustomCount = cardMerged.preservedKeys.length + flyerMerged.preservedKeys.length;
  const label = nextLocale === "de" ? "Deutsch (DE)" : "English (EN)";
  if (keptCustomCount > 0) {
    toast.info(`Switched print language to ${label} (kept ${keptCustomCount} custom field edit${keptCustomCount > 1 ? "s" : ""}).`);
  } else {
    toast.success(`Switched print language to ${label}`);
  }
}

function resetCardCopy() {
  cardCopy.value = createDefaultCardCopy(
    hostLabel.value,
    initialVenueTag.value,
    locale.value,
  );
  cardVisibility.value = createDefaultCardVisibility();
  frontQrSizeMm.value = FRONT_QR_DEFAULT_MM;
  toast.success(`Reset ${locale.value.toUpperCase()} card text & fields to defaults`);
}

function resetFlyerCopy() {
  flyerCopy.value = createDefaultFlyerCopy(
    hostLabel.value,
    initialVenue.value,
    locale.value,
  );
  flyerVisibility.value = createDefaultFlyerVisibility();
  toast.success(`Reset ${locale.value.toUpperCase()} flyer text & fields to defaults`);
}

function resetAllToDefaults() {
  clearStoredPrintKitConfig();
  originMode.value = "domain";
  customWebsiteUrl.value = DEFAULT_DROPNOTE_ORIGIN;
  colorMode.value = "ink-saver";
  textScale.value = "standard";
  sideMode.value = "both";
  cardCount.value = 12;
  frontQrSizeMm.value = FRONT_QR_DEFAULT_MM;
  cardVisibility.value = createDefaultCardVisibility();
  flyerVisibility.value = createDefaultFlyerVisibility();
  cardCopy.value = createDefaultCardCopy(
    normalizeHostLabel(DEFAULT_DROPNOTE_ORIGIN),
    initialVenueTag.value,
    locale.value,
  );
  flyerCopy.value = createDefaultFlyerCopy(
    normalizeHostLabel(DEFAULT_DROPNOTE_ORIGIN),
    initialVenue.value,
    locale.value,
  );
  toast.success(`Reset Print Kit to ${locale.value.toUpperCase()} JSON defaults`);
}

function handleExportJson() {
  const json = serializePrintKitConfig(buildCurrentConfig());
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dropnote-print-kit-${locale.value}.json`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast.success(`Exported dropnote-print-kit-${locale.value}.json`);
}

function triggerJsonImport() {
  jsonInputRef.value?.click();
}

async function handleImportJsonFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parsePrintKitConfig(text);
    if (!parsed.ok) {
      toast.error(parsed.error);
      return;
    }
    applyConfig(parsed.config);
    toast.success(`Loaded Print Kit preset (${parsed.config.locale.toUpperCase()})`);
  } catch {
    toast.error("Could not read JSON file.");
  }
}

async function handleDownloadPdf() {
  if (exportingPdf.value) return;
  exportingPdf.value = true;
  try {
    if (tab.value === "cards") {
      await exportDropCodeCardsPdf({
        count: cardCount.value,
        sideMode: sideMode.value,
        colorMode: colorMode.value,
        showCenterHint: cardVisibility.value.centerHint,
        websiteUrl: websiteUrl.value,
        copy: cardCopy.value,
        locale: locale.value,
        sheetCopy: sheetCopy.value,
        visibility: cardVisibility.value,
        textScale: textScale.value,
        frontQrSizeMm: frontQrSizeMm.value,
      });
      toast.success(
        sideMode.value === "foldable"
          ? `Downloaded dropnote-dropcode-cards-foldable-a4-${locale.value}.pdf`
          : `Downloaded dropnote-dropcode-cards-tarot-a4-${locale.value}.pdf`,
      );
    } else {
      await exportFlyerPdf({
        websiteUrl: websiteUrl.value,
        colorMode: colorMode.value,
        flyerCopy: flyerCopy.value,
        cardCopy: cardCopy.value,
        locale: locale.value,
        flyerVisibility: flyerVisibility.value,
        cardVisibility: cardVisibility.value,
        textScale: textScale.value,
        frontQrSizeMm: frontQrSizeMm.value,
      });
      toast.success(`Downloaded dropnote-flyer-a4-${locale.value}.pdf`);
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Could not export A4 PDF.");
  } finally {
    exportingPdf.value = false;
  }
}

function handlePrint() {
  if (typeof window === "undefined") return;
  const inIframe = window.self !== window.top;
  try {
    window.print();
    if (inIframe) {
      toast.info(
        "If printing is blocked inside this frame, use A4 PDF to save and print cleanly.",
      );
    }
  } catch {
    toast.info("Use A4 PDF to export and print your A4 sheets.");
  }
}
</script>

<template>
  <AppShell
    title="Print Kit"
    :subtitle="`A4 sheets · Mini Tarot 45×75 mm · ${hostLabel}`"
    :back="backLink"
  >
    <template #right>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="exportingPdf"
          class="theme-motion inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95 active:scale-[0.98] disabled:opacity-50"
          @click="handleDownloadPdf"
        >
          <Loader2 v-if="exportingPdf" class="size-3.5 animate-spin" aria-hidden="true" />
          <Download v-else class="size-3.5" aria-hidden="true" />
          <span>{{ exportingPdf ? "Exporting…" : "A4 PDF" }}</span>
        </button>

        <button
          type="button"
          aria-label="Print current sheet"
          class="theme-motion hidden min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 sm:inline-flex"
          @click="handlePrint"
        >
          <Printer class="size-3.5" aria-hidden="true" />
          <span>Print</span>
        </button>
      </div>
    </template>

    <div class="space-y-5">
      <!-- Controls & Customization — Hidden when printing -->
      <div class="space-y-3.5 print:hidden">
        <!-- Tabs -->
        <div
          role="tablist"
          aria-label="Print sheet type"
          class="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-secondary p-1"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'cards'"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
                tab === 'cards'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-foreground/80 hover:text-foreground',
              )
            "
            @click="tab = 'cards'"
          >
            <CircleDot class="size-4 shrink-0" aria-hidden="true" />
            <span>DropCode Cards (45 × 75 mm)</span>
          </button>

          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'flyer'"
            :class="
              cn(
                'theme-motion flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold',
                tab === 'flyer'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-foreground/80 hover:text-foreground',
              )
            "
            @click="tab = 'flyer'"
          >
            <FileText class="size-4 shrink-0" aria-hidden="true" />
            <span>App Flyer (A4)</span>
          </button>
        </div>

        <!-- Language, Color Mode, Text Size & JSON Preset Toolbar -->
        <div class="surface-card space-y-3 px-4 py-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2 text-muted-foreground">
              <Globe class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <strong class="text-foreground">A4 Portrait</strong> ·
                {{
                  tab === "cards"
                    ? "Mini Tarot 45 × 75 mm (45 × 45 mm DropCode + quiet buffer)"
                    : "App Flyer + cut-out starter card"
                }}
              </span>
              <NuxtLink to="/about" class="font-semibold text-primary hover:underline">
                About &amp; Help ↗
              </NuxtLink>
            </div>

            <!-- JSON Import / Export / Reset -->
            <div class="flex flex-wrap items-center gap-1.5">
              <input
                ref="jsonInputRef"
                type="file"
                accept="application/json,.json"
                class="hidden"
                @change="handleImportJsonFile"
              />
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary/80"
                @click="triggerJsonImport"
              >
                <FileUp class="size-3" aria-hidden="true" />
                <span>Import JSON</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary/80"
                @click="handleExportJson"
              >
                <FileDown class="size-3" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                @click="resetAllToDefaults"
              >
                <RotateCcw class="size-3" aria-hidden="true" />
                <span>Reset All</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5">
            <!-- Print Language (EN / DE) -->
            <div
              class="flex items-center gap-1 rounded-xl border border-border bg-secondary p-0.5"
              title="Language of printed cards, flyers, and PDF headers"
            >
              <Languages class="ml-1.5 size-3 text-muted-foreground" aria-hidden="true" />
              <span class="px-1 text-[10px] font-semibold text-muted-foreground">Print Lang:</span>
              <button
                v-for="loc in PRINT_LOCALES"
                :key="loc.id"
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap',
                    locale === loc.id
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="switchLocale(loc.id)"
              >
                {{ loc.id.toUpperCase() }} · {{ loc.nativeLabel }}
              </button>
            </div>

            <!-- Color Mode -->
            <div
              class="flex items-center gap-1 rounded-xl border border-border bg-secondary p-0.5"
              title="Ink-saver keeps the DropCode square pure white for crisp camera detection"
            >
              <Palette class="ml-1.5 size-3 text-muted-foreground" aria-hidden="true" />
              <button
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap',
                    colorMode === 'ink-saver'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="colorMode = 'ink-saver'"
              >
                Ink-Saver Color
              </button>
              <button
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap',
                    colorMode === 'monochrome'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="colorMode = 'monochrome'"
              >
                Pure B&amp;W
              </button>
            </div>

            <!-- Text Scale -->
            <div
              class="flex items-center gap-1 rounded-xl border border-border bg-secondary p-0.5"
              title="Adjust printed text size across cards and flyers"
            >
              <Type class="ml-1.5 size-3 text-muted-foreground" aria-hidden="true" />
              <button
                v-for="scaleOpt in (
                  [
                    { id: 'compact', label: 'Compact' },
                    { id: 'standard', label: 'Standard' },
                    { id: 'large', label: 'Large' },
                  ] as const
                )"
                :key="scaleOpt.id"
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap',
                    textScale === scaleOpt.id
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="textScale = scaleOpt.id"
              >
                {{ scaleOpt.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- Website Target URL & Front QR Size Controls -->
        <div class="surface-card space-y-3 px-4 py-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="space-y-0.5">
              <p class="font-bold text-foreground">Website URL &amp; QR Target</p>
              <p class="text-[11px] text-muted-foreground">
                Drives printed link labels &amp; website QR codes (hand-drawn DropCodes remain unique per drop).
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-secondary p-0.5">
              <button
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap',
                    originMode === 'domain'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="originMode = 'domain'"
              >
                dropnote.ch
              </button>
              <button
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap',
                    originMode === 'preview'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="originMode = 'preview'"
              >
                Preview URL
              </button>
              <button
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap',
                    originMode === 'custom'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="originMode = 'custom'"
              >
                Custom URL
              </button>
            </div>
          </div>

          <div
            v-if="originMode === 'custom'"
            class="flex flex-col gap-1.5 sm:flex-row sm:items-center"
          >
            <div class="flex-1">
              <label for="custom-website-url" class="sr-only">Custom Website URL</label>
              <input
                id="custom-website-url"
                v-model="customWebsiteUrl"
                type="url"
                placeholder="https://dropnote.ch or https://cafe.example.ch/drop"
                class="w-full rounded-xl border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground outline-none focus:border-ring"
              />
            </div>
            <p
              class="text-[11px] font-medium"
              :class="customUrlValid ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400'"
            >
              <template v-if="customUrlValid">
                QR opens <span class="font-mono text-foreground">{{ websiteUrl }}</span>
              </template>
              <template v-else>
                Enter a valid domain or URL (fallback: dropnote.ch)
              </template>
            </p>
          </div>

          <!-- Front Website QR Size & Toggle (visible on Cards tab or Flyer with Starter Card) -->
          <div
            v-if="tab === 'cards' || flyerVisibility.starterCard"
            class="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-2.5"
          >
            <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground select-none">
              <input
                v-model="cardVisibility.frontQr"
                type="checkbox"
                class="size-4 rounded border-border accent-primary"
              />
              <QrCode class="size-3.5 text-primary" aria-hidden="true" />
              <span>Show Website QR on Card Front (right of {{ hostLabel }})</span>
            </label>

            <div
              v-if="cardVisibility.frontQr"
              class="flex flex-wrap items-center gap-2.5"
            >
              <label for="front-qr-size" class="text-[11px] font-semibold text-muted-foreground">
                QR Size: <strong class="font-mono text-foreground">{{ frontQrSizeMm.toFixed(1) }} mm</strong>
              </label>
              <input
                id="front-qr-size"
                v-model.number="frontQrSizeMm"
                type="range"
                :min="FRONT_QR_MIN_MM"
                :max="FRONT_QR_MAX_MM"
                step="0.5"
                class="h-1.5 w-28 cursor-pointer accent-primary"
              />
              <div class="flex items-center gap-1">
                <button
                  v-for="preset in (
                    [
                      { label: 'S', size: 9 },
                      { label: 'M', size: 11.5 },
                      { label: 'L', size: 14 },
                    ] as const
                  )"
                  :key="preset.label"
                  type="button"
                  :class="
                    cn(
                      'rounded-lg border px-2 py-0.5 text-[10px] font-bold',
                      Math.abs(frontQrSizeMm - preset.size) < 0.25
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-secondary text-muted-foreground hover:text-foreground',
                    )
                  "
                  @click="frontQrSizeMm = preset.size"
                >
                  {{ preset.label }} {{ preset.size }}mm
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- DROPCODE CARDS CONTROLS -->
        <section v-if="tab === 'cards'" class="surface-card space-y-4 p-4 sm:p-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="max-w-xl space-y-1">
              <h2 class="font-display text-base font-bold text-foreground">
                Mini Tarot DropCode Cards (45 × 75 mm)
              </h2>
              <p class="text-xs leading-relaxed text-muted-foreground">
                Pure white 45 × 45 mm DropCode zone with an extra 5.5 mm quiet buffer, 1:1
                symmetric duplex margins (9 mm sides · 28 mm top/bottom · 4 × 8 mm card gutters),
                and corner crop marks. Print at <strong>100% / Actual Size</strong>.
              </p>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="exportingPdf"
                class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
                @click="handleDownloadPdf"
              >
                <Loader2 v-if="exportingPdf" class="size-3.5 animate-spin" aria-hidden="true" />
                <Download v-else class="size-3.5" aria-hidden="true" />
                <span>{{ exportingPdf ? "Exporting…" : "Download A4 PDF" }}</span>
              </button>
              <button
                type="button"
                class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
                @click="handlePrint"
              >
                <Printer class="size-3.5" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <!-- Card Count -->
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="cnt in countChoices"
                :key="cnt"
                type="button"
                :class="
                  cn(
                    'theme-motion min-h-9 rounded-xl border px-3 text-xs font-semibold tabular-nums whitespace-nowrap',
                    cardCount === cnt
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary text-secondary-foreground',
                  )
                "
                @click="cardCount = cnt"
              >
                {{ cnt }} Cards / A4
              </button>
            </div>

            <!-- Side Mode -->
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="mode in (
                  [
                    { id: 'both', label: 'Front & Back (Duplex)' },
                    { id: 'foldable', label: 'Foldable (90×75 mm)' },
                    { id: 'front', label: 'Front Only' },
                    { id: 'back', label: 'Back Only' },
                  ] as const
                )"
                :key="mode.id"
                type="button"
                :class="
                  cn(
                    'theme-motion min-h-9 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap',
                    sideMode === mode.id
                      ? 'border-primary/60 bg-primary/15 text-primary'
                      : 'border-border bg-secondary text-muted-foreground hover:text-foreground',
                  )
                "
                @click="sideMode = mode.id"
              >
                {{ mode.label }}
              </button>
            </div>
          </div>

          <!-- Venue Tag & Print Marks / Visuals Pills -->
          <div class="space-y-3 border-t border-border pt-3">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
              <div>
                <div class="mb-1 flex items-center justify-between gap-2">
                  <label for="card-venue-tag" class="block text-xs font-semibold text-foreground">
                    Venue / Space or Perk Tag (Optional)
                  </label>
                  <label class="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground select-none">
                    <input
                      v-model="cardVisibility.venueTag"
                      type="checkbox"
                      class="size-3.5 rounded border-border accent-primary"
                    />
                    <span>Show tag</span>
                  </label>
                </div>
                <input
                  id="card-venue-tag"
                  v-model="cardCopy.venueTag"
                  :disabled="!cardVisibility.venueTag"
                  type="text"
                  maxlength="60"
                  placeholder="e.g. Patio Coffee · Show matched card for 10% off"
                  class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-ring disabled:opacity-50"
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
                  @click="showCardEditor = !showCardEditor"
                >
                  <span>
                    {{ showCardEditor ? "Hide Text & Field Manager" : `Manage Card Text & Fields (${activeCardFieldsCount}/12)` }}
                  </span>
                  <ChevronUp v-if="showCardEditor" class="size-3.5" aria-hidden="true" />
                  <ChevronDown v-else class="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <!-- Print Marks & Visual Chrome Toggles -->
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="mr-1 text-[11px] font-semibold text-muted-foreground">
                Print Marks &amp; Visuals:
              </span>
              <button
                v-for="toggle in (
                  [
                    { key: 'centerHint', label: 'Center guide' },
                    { key: 'frontChatIdBox', label: '6-digit Chat ID' },
                    { key: 'cropMarks', label: 'Crop marks' },
                    { key: 'cutBorder', label: 'Cut borders' },
                    { key: 'sheetHeader', label: 'Sheet header' },
                    { key: 'edgeTrimTicks', label: 'Trim ticks' },
                    { key: 'cardNumbers', label: 'Card #' },
                    { key: 'accentBar', label: 'Accent bar' },
                    { key: 'brandIcon', label: 'Brand icon' },
                  ] as const
                )"
                :key="toggle.key"
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                    cardVisibility[toggle.key]
                      ? 'border-primary/50 bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )
                "
                @click="cardVisibility[toggle.key] = !cardVisibility[toggle.key]"
              >
                {{ cardVisibility[toggle.key] ? "✓ " : "" }}{{ toggle.label }}
              </button>
            </div>
          </div>

          <CardFieldsManager
            v-if="showCardEditor"
            v-model:copy="cardCopy"
            v-model:visibility="cardVisibility"
            :locale="locale"
            @reset="resetCardCopy"
          />
        </section>

        <!-- APP FLYER CONTROLS -->
        <section v-else class="surface-card space-y-4 p-4 sm:p-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="max-w-xl space-y-1">
              <h2 class="font-display text-base font-bold text-foreground">
                DropNote A4 Flyer &amp; Starter Mini Tarot Card
              </h2>
              <p class="text-xs leading-relaxed text-muted-foreground">
                Post in cafés, studios, bookstores, or events — includes a direct QR to
                <span class="font-mono text-foreground">{{ hostLabel }}</span> and an optional
                cut-out foldable 45 × 75 mm starter DropCode card.
              </p>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="exportingPdf"
                class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
                @click="handleDownloadPdf"
              >
                <Loader2 v-if="exportingPdf" class="size-3.5 animate-spin" aria-hidden="true" />
                <Download v-else class="size-3.5" aria-hidden="true" />
                <span>{{ exportingPdf ? "Exporting…" : "Download A4 PDF" }}</span>
              </button>
              <button
                type="button"
                class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
                @click="handlePrint"
              >
                <Printer class="size-3.5" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label for="flyer-headline" class="mb-1 block text-xs font-semibold text-foreground">
                Headline
              </label>
              <input
                id="flyer-headline"
                v-model="flyerCopy.headline"
                type="text"
                maxlength="110"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring"
              />
            </div>
            <div>
              <div class="mb-1 flex items-center justify-between gap-2">
                <label for="flyer-venue" class="block text-xs font-semibold text-foreground">
                  Venue or Event Label (Optional)
                </label>
                <label class="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground select-none">
                  <input
                    v-model="flyerVisibility.venueLine"
                    type="checkbox"
                    class="size-3.5 rounded border-border accent-primary"
                  />
                  <span>Show badge</span>
                </label>
              </div>
              <input
                id="flyer-venue"
                v-model="flyerCopy.venueLine"
                :disabled="!flyerVisibility.venueLine"
                type="text"
                maxlength="48"
                placeholder="e.g. Patio Coffee · Campus Night"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-ring disabled:opacity-50"
              />
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="toggle in (
                  [
                    { key: 'qr', label: `QR to ${hostLabel}` },
                    { key: 'starterCard', label: 'Starter 90×75 mm card' },
                    { key: 'steps', label: '3-step guide' },
                    { key: 'safetyLine', label: 'Safety banner' },
                    { key: 'accentBar', label: 'Accent bar' },
                    { key: 'brandIcon', label: 'Brand icon' },
                  ] as const
                )"
                :key="toggle.key"
                type="button"
                :class="
                  cn(
                    'theme-motion rounded-lg border px-2.5 py-1 text-[11px] font-semibold',
                    flyerVisibility[toggle.key]
                      ? 'border-primary/50 bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )
                "
                @click="flyerVisibility[toggle.key] = !flyerVisibility[toggle.key]"
              >
                {{ flyerVisibility[toggle.key] ? "✓ " : "" }}{{ toggle.label }}
              </button>
            </div>

            <button
              type="button"
              class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
              @click="showFlyerEditor = !showFlyerEditor"
            >
              <span>{{ showFlyerEditor ? "Hide Flyer Field Manager" : "Manage Flyer Text & Fields" }}</span>
              <ChevronUp v-if="showFlyerEditor" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <FlyerFieldsManager
            v-if="showFlyerEditor"
            v-model:copy="flyerCopy"
            v-model:visibility="flyerVisibility"
            :locale="locale"
            @reset="resetFlyerCopy"
          />
        </section>
      </div>

      <!-- Printable Sheet Preview & Actual Print Output -->
      <PrintableDropCodeSheet
        v-if="tab === 'cards'"
        :count="cardCount"
        :side-mode="sideMode"
        :color-mode="colorMode"
        :show-center-hint="cardVisibility.centerHint"
        :host-label="hostLabel"
        :copy="cardCopy"
        :locale="locale"
        :sheet-copy="sheetCopy"
        :visibility="cardVisibility"
        :text-scale="textScale"
        :front-qr-size-mm="frontQrSizeMm"
        :qr-data-url="qrDataUrl"
      />
      <PrintableFlyerSheet
        v-else
        :app-origin="websiteUrl"
        :host-label="hostLabel"
        :color-mode="colorMode"
        :flyer-copy="flyerCopy"
        :card-copy="cardCopy"
        :flyer-visibility="flyerVisibility"
        :card-visibility="cardVisibility"
        :text-scale="textScale"
        :front-qr-size-mm="frontQrSizeMm"
        :qr-data-url="qrDataUrl"
      />
    </div>
  </AppShell>
</template>
