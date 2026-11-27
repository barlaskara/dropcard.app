<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  ChevronDown,
  ChevronUp,
  CircleDot,
  Download,
  FileText,
  Globe,
  Loader2,
  Palette,
  Printer,
  RotateCcw,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import PrintableDropCodeSheet from "~/features/print-kit/PrintableDropCodeSheet.vue";
import PrintableFlyerSheet from "~/features/print-kit/PrintableFlyerSheet.vue";
import { exportDropCodeCardsPdf, exportFlyerPdf } from "~/features/print-kit/printPdf";
import {
  DEFAULT_DROPNOTE_ORIGIN,
  createDefaultCardCopy,
  createDefaultFlyerCopy,
  normalizeHostLabel,
  type CardColorMode,
  type CardSideMode,
  type DropCodeCardCopy,
  type FlyerCopy,
  type PrintTab,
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

const tab = ref<PrintTab>("cards");
const originMode = ref<"domain" | "preview">("domain");
const browserOrigin = ref(DEFAULT_DROPNOTE_ORIGIN);
const colorMode = ref<CardColorMode>("ink-saver");

// DropCode Mini Tarot card options
const sideMode = ref<CardSideMode>("both");
const cardCount = ref<number>(12);
const showCenterHint = ref(true);
const showCardEditor = ref(false);

// Flyer options
const includeQr = ref(true);
const includeStarterCard = ref(true);
const showFlyerEditor = ref(false);

const exportingPdf = ref(false);

onMounted(() => {
  browserOrigin.value = window.location.origin;
});

const appOrigin = computed(() =>
  originMode.value === "domain" ? DEFAULT_DROPNOTE_ORIGIN : browserOrigin.value,
);
const hostLabel = computed(() => normalizeHostLabel(appOrigin.value));

const cardCopy = ref<DropCodeCardCopy>(
  createDefaultCardCopy(hostLabel.value, initialVenueTag.value),
);
const flyerCopy = ref<FlyerCopy>(
  createDefaultFlyerCopy(hostLabel.value, initialVenue.value),
);

// Keep host domain updated inside copy fields when switching originMode unless customized
watch(hostLabel, (nextHost, prevHost) => {
  const prevDefaultsCard = createDefaultCardCopy(prevHost, cardCopy.value.venueTag);
  if (cardCopy.value.receiverBody === prevDefaultsCard.receiverBody) {
    cardCopy.value.receiverBody = createDefaultCardCopy(nextHost).receiverBody;
  }
  if (cardCopy.value.senderBody === prevDefaultsCard.senderBody) {
    cardCopy.value.senderBody = createDefaultCardCopy(nextHost).senderBody;
  }
  if (cardCopy.value.ageBody === prevDefaultsCard.ageBody) {
    cardCopy.value.ageBody = createDefaultCardCopy(nextHost).ageBody;
  }
  if (cardCopy.value.safetyBody === prevDefaultsCard.safetyBody) {
    cardCopy.value.safetyBody = createDefaultCardCopy(nextHost).safetyBody;
  }
  if (cardCopy.value.footerNote === prevDefaultsCard.footerNote) {
    cardCopy.value.footerNote = createDefaultCardCopy(nextHost).footerNote;
  }

  const prevDefaultsFlyer = createDefaultFlyerCopy(prevHost, flyerCopy.value.venueLine);
  if (flyerCopy.value.step2Body === prevDefaultsFlyer.step2Body) {
    flyerCopy.value.step2Body = createDefaultFlyerCopy(nextHost).step2Body;
  }
  if (flyerCopy.value.step3Body === prevDefaultsFlyer.step3Body) {
    flyerCopy.value.step3Body = createDefaultFlyerCopy(nextHost).step3Body;
  }
  if (flyerCopy.value.safetyLine === prevDefaultsFlyer.safetyLine) {
    flyerCopy.value.safetyLine = createDefaultFlyerCopy(nextHost).safetyLine;
  }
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

function resetCardCopy() {
  cardCopy.value = createDefaultCardCopy(hostLabel.value, initialVenueTag.value);
  toast.success("Reset card text to defaults");
}

function resetFlyerCopy() {
  flyerCopy.value = createDefaultFlyerCopy(hostLabel.value, initialVenue.value);
  toast.success("Reset flyer text to defaults");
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
        showCenterHint: showCenterHint.value,
        appOrigin: appOrigin.value,
        copy: cardCopy.value,
      });
      toast.success(
        sideMode.value === "foldable"
          ? "Downloaded dropnote-dropcode-cards-foldable-a4.pdf"
          : "Downloaded dropnote-dropcode-cards-tarot-a4.pdf",
      );
    } else {
      await exportFlyerPdf({
        appOrigin: appOrigin.value,
        colorMode: colorMode.value,
        includeQr: includeQr.value,
        includeStarterCard: includeStarterCard.value,
        showCenterHint: showCenterHint.value,
        flyerCopy: flyerCopy.value,
        cardCopy: cardCopy.value,
      });
      toast.success("Downloaded dropnote-flyer-a4.pdf");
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
    subtitle="A4 sheets · Mini Tarot 45×75 mm · dropnote.ch"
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

        <!-- Origin & Ink-Saver Color Bar -->
        <div class="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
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
            <NuxtLink
              to="/about"
              class="font-semibold text-primary hover:underline"
            >
              About &amp; Help ↗
            </NuxtLink>
          </div>

          <div class="flex flex-wrap items-center gap-2">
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

            <!-- Target Website URL -->
            <div class="flex items-center gap-1 rounded-xl border border-border bg-secondary p-0.5">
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

          <div class="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2 sm:items-center">
            <div>
              <label
                for="card-venue-tag"
                class="mb-1 block text-xs font-semibold text-foreground"
              >
                Venue / Space or Perk Tag (Optional)
              </label>
              <input
                id="card-venue-tag"
                v-model="cardCopy.venueTag"
                type="text"
                maxlength="60"
                placeholder="e.g. Patio Coffee · Show matched card for 10% off"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-ring"
              />
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 sm:pt-5">
              <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none">
                <input
                  v-model="showCenterHint"
                  type="checkbox"
                  class="size-4 rounded border-border accent-primary"
                />
                <span>Show faint center drawing guide</span>
              </label>

              <button
                type="button"
                class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
                @click="showCardEditor = !showCardEditor"
              >
                <span>{{ showCardEditor ? "Hide Text Editor" : "Edit Card Text" }}</span>
                <ChevronUp v-if="showCardEditor" class="size-3.5" aria-hidden="true" />
                <ChevronDown v-else class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <!-- Editable Card Instructions Panel -->
          <div
            v-if="showCardEditor"
            class="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5"
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs font-bold text-foreground">
                Customize Front &amp; Back Card Copy (Updates Live Preview &amp; PDF)
              </p>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                @click="resetCardCopy"
              >
                <RotateCcw class="size-3" aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label for="ed-front-headline" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Front Headline
                </label>
                <input
                  id="ed-front-headline"
                  v-model="cardCopy.frontHeadline"
                  type="text"
                  maxlength="40"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div>
                <label for="ed-front-subline" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Front Subline (by flip arrow)
                </label>
                <input
                  id="ed-front-subline"
                  v-model="cardCopy.frontSubline"
                  type="text"
                  maxlength="90"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="ed-back-notice" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Back Top Notice (before steps)
                </label>
                <input
                  id="ed-back-notice"
                  v-model="cardCopy.backNotice"
                  type="text"
                  maxlength="80"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div>
                <label for="ed-rec-head" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Back Section 1 Title (Receiver)
                </label>
                <input
                  id="ed-rec-head"
                  v-model="cardCopy.receiverHeading"
                  type="text"
                  maxlength="40"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
                <label for="ed-rec-body" class="mt-2 mb-1 block text-[11px] font-semibold text-foreground">
                  Back Section 1 Steps (one step per line)
                </label>
                <textarea
                  id="ed-rec-body"
                  v-model="cardCopy.receiverBody"
                  rows="3"
                  maxlength="200"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div>
                <label for="ed-send-head" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Back Section 2 Title (Dropper / Sender)
                </label>
                <input
                  id="ed-send-head"
                  v-model="cardCopy.senderHeading"
                  type="text"
                  maxlength="40"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
                <label for="ed-send-body" class="mt-2 mb-1 block text-[11px] font-semibold text-foreground">
                  Back Section 2 Steps (one step per line)
                </label>
                <textarea
                  id="ed-send-body"
                  v-model="cardCopy.senderBody"
                  rows="3"
                  maxlength="220"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div>
                <label for="ed-age-head" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Age Box Title
                </label>
                <input
                  id="ed-age-head"
                  v-model="cardCopy.ageHeading"
                  type="text"
                  maxlength="40"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
                <label for="ed-age-body" class="mt-2 mb-1 block text-[11px] font-semibold text-foreground">
                  Age Box Text
                </label>
                <textarea
                  id="ed-age-body"
                  v-model="cardCopy.ageBody"
                  rows="2"
                  maxlength="120"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div>
                <label for="ed-safety-head" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Safety Box Title
                </label>
                <input
                  id="ed-safety-head"
                  v-model="cardCopy.safetyHeading"
                  type="text"
                  maxlength="40"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
                <label for="ed-safety-body" class="mt-2 mb-1 block text-[11px] font-semibold text-foreground">
                  Safety Box Text
                </label>
                <textarea
                  id="ed-safety-body"
                  v-model="cardCopy.safetyBody"
                  rows="3"
                  maxlength="180"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="ed-footer-note" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Bottom Card Help / Link Line
                </label>
                <input
                  id="ed-footer-note"
                  v-model="cardCopy.footerNote"
                  type="text"
                  maxlength="70"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>
            </div>
          </div>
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
                maxlength="100"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring"
              />
            </div>
            <div>
              <label for="flyer-venue" class="mb-1 block text-xs font-semibold text-foreground">
                Venue or Event Label (Optional)
              </label>
              <input
                id="flyer-venue"
                v-model="flyerCopy.venueLine"
                type="text"
                maxlength="48"
                placeholder="e.g. Patio Coffee · Campus Night"
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-ring"
              />
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div class="flex flex-wrap items-center gap-4">
              <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none">
                <input
                  v-model="includeQr"
                  type="checkbox"
                  class="size-4 rounded border-border accent-primary"
                />
                <span>Include QR code to {{ hostLabel }}</span>
              </label>

              <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none">
                <input
                  v-model="includeStarterCard"
                  type="checkbox"
                  class="size-4 rounded border-border accent-primary"
                />
                <span>Include cut-out 90 × 75 mm starter card</span>
              </label>
            </div>

            <button
              type="button"
              class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-foreground hover:bg-secondary/80"
              @click="showFlyerEditor = !showFlyerEditor"
            >
              <span>{{ showFlyerEditor ? "Hide Flyer Text Editor" : "Edit Flyer Instructions" }}</span>
              <ChevronUp v-if="showFlyerEditor" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <!-- Editable Flyer Instructions Panel -->
          <div
            v-if="showFlyerEditor"
            class="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5"
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs font-bold text-foreground">
                Customize Flyer Steps &amp; Safety Copy (Updates Preview &amp; PDF)
              </p>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                @click="resetFlyerCopy"
              >
                <RotateCcw class="size-3" aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            </div>

            <div class="space-y-2.5">
              <div>
                <label for="fl-subline" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Intro Description
                </label>
                <textarea
                  id="fl-subline"
                  v-model="flyerCopy.subline"
                  rows="2"
                  maxlength="220"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label for="fl-s1t" class="mb-1 block text-[11px] font-semibold text-foreground">
                    Step 1 Title
                  </label>
                  <input
                    id="fl-s1t"
                    v-model="flyerCopy.step1Title"
                    type="text"
                    maxlength="32"
                    class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                  <textarea
                    v-model="flyerCopy.step1Body"
                    aria-label="Step 1 description"
                    rows="3"
                    maxlength="160"
                    class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                </div>

                <div>
                  <label for="fl-s2t" class="mb-1 block text-[11px] font-semibold text-foreground">
                    Step 2 Title
                  </label>
                  <input
                    id="fl-s2t"
                    v-model="flyerCopy.step2Title"
                    type="text"
                    maxlength="32"
                    class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                  <textarea
                    v-model="flyerCopy.step2Body"
                    aria-label="Step 2 description"
                    rows="3"
                    maxlength="160"
                    class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                </div>

                <div>
                  <label for="fl-s3t" class="mb-1 block text-[11px] font-semibold text-foreground">
                    Step 3 Title
                  </label>
                  <input
                    id="fl-s3t"
                    v-model="flyerCopy.step3Title"
                    type="text"
                    maxlength="32"
                    class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                  <textarea
                    v-model="flyerCopy.step3Body"
                    aria-label="Step 3 description"
                    rows="3"
                    maxlength="160"
                    class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                  />
                </div>
              </div>

              <div>
                <label for="fl-safety" class="mb-1 block text-[11px] font-semibold text-foreground">
                  Age &amp; Safety Notice
                </label>
                <textarea
                  id="fl-safety"
                  v-model="flyerCopy.safetyLine"
                  rows="2"
                  maxlength="220"
                  class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Printable Sheet Preview & Actual Print Output -->
      <PrintableDropCodeSheet
        v-if="tab === 'cards'"
        :count="cardCount"
        :side-mode="sideMode"
        :color-mode="colorMode"
        :show-center-hint="showCenterHint"
        :host-label="hostLabel"
        :copy="cardCopy"
      />
      <PrintableFlyerSheet
        v-else
        :app-origin="appOrigin"
        :host-label="hostLabel"
        :color-mode="colorMode"
        :include-qr="includeQr"
        :include-starter-card="includeStarterCard"
        :show-center-hint="showCenterHint"
        :flyer-copy="flyerCopy"
        :card-copy="cardCopy"
      />
    </div>
  </AppShell>
</template>
