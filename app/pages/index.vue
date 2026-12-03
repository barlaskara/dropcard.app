<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowRight,
  ChevronRight,
  HelpCircle,
  Lock,
  MapPin,
  MessagesSquare,
  PenTool,
  QrCode,
  ScanLine,
  X,
} from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import AppShell from "~/components/matchbox/AppShell.vue";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useNotifications } from "~/composables/useNotifications";

useSeoMeta({
  title: "Drop a Note — DropNote",
  description:
    "Create a hand-drawn DropCode or Quick QR Note to open an anonymous 48h chat with Swiss-grade privacy on dropnote.ch.",
});

const { authed } = useAuthed();
const { chatsSnapshot } = useNotifications();
const pendingChatsCount = computed(
  () => chatsSnapshot.value.filter((c) => c.waiting_for_join).length,
);

const modePickerOpen = ref(false);
const guideOpen = ref(false);

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "Create a DropCode or screen QR",
    body: "On any paper draw 4 corner markers and your free doodle/art piece in the middle, and capture with your camera — or show an on-screen Quick QR for live chat.",
  },
  {
    num: "02",
    title: "Hand over or lock to a spot",
    body: "Pass the note in person, share the link, or add an optional GPS / OpenStreetMap Location Lock.",
  },
  {
    num: "03",
    title: "Chat anonymously for 48h",
    body: "As soon as someone scans your DropCode or QR, an ephemeral 48h chat opens automatically.",
  },
];
</script>

<template>
  <AppShell title="Drop a Note" subtitle="Anonymous 48h notes via DropCode or QR">
    <template #right>
      <button
        type="button"
        class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="guideOpen = true"
      >
        <HelpCircle class="size-4 text-primary" aria-hidden="true" />
        <span>Guide</span>
      </button>
    </template>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <!-- Primary Orientation & Two-Path Entry -->
      <div class="space-y-5 lg:col-span-7">
        <section class="surface-card space-y-4 p-5 sm:p-6">
          <div class="space-y-1">
            <h2
              class="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl [text-wrap:balance]"
            >
              Scan a DropCode <em class="text-primary">or Drop a Note</em>
            </h2>
            <p class="max-w-lg text-xs leading-relaxed text-muted-foreground">
              Unlock a note you received or leave one of your own — no account or printer required.
            </p>
          </div>

          <div class="grid grid-cols-1 gap-3">
            <NuxtLink
              to="/scan"
              class="theme-motion group flex min-h-[4.75rem] w-full items-center gap-3.5 rounded-2xl border border-primary/35 bg-primary/8 p-4 text-left text-foreground hover:border-primary hover:bg-primary/12 active:scale-[0.99]"
            >
              <span
                class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"
              >
                <ScanLine class="size-5" aria-hidden="true" />
              </span>
              <span class="min-w-0 flex-1 space-y-0.5">
                <span class="block text-sm font-bold text-foreground">Scan a DropCode</span>
                <span class="block text-xs text-muted-foreground">
                  Received a DropCode or QR? Open camera to unlock the Note
                </span>
              </span>
              <ArrowRight
                class="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </NuxtLink>

            <button
              type="button"
              class="theme-motion group flex min-h-[4.75rem] w-full items-center gap-3.5 rounded-2xl bg-primary p-4 text-left text-primary-foreground shadow-lift hover:opacity-95 active:scale-[0.99]"
              @click="modePickerOpen = true"
            >
              <span
                class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-foreground/15 text-primary-foreground"
              >
                <PenTool class="size-5" aria-hidden="true" />
              </span>
              <span class="min-w-0 flex-1 space-y-0.5">
                <span class="block text-sm font-bold">Drop a Note</span>
                <span class="block text-xs text-primary-foreground/85">
                  Want to Drop a Note to someone? Create a DropCode and Drop it off!
                </span>
              </span>
              <ArrowRight
                class="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        <!-- Quiet Hub Navigation -->
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs font-semibold text-muted-foreground">
          <NuxtLink
            to="/chats"
            class="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground hover:underline"
          >
            <MessagesSquare class="size-3.5 text-primary" aria-hidden="true" />
            <span>Pending Chats{{ pendingChatsCount ? ` (${pendingChatsCount})` : "" }}</span>
          </NuxtLink>
          <span aria-hidden="true" class="text-border">·</span>
          <NuxtLink
            to="/spaces"
            class="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground hover:underline"
          >
            <MapPin class="size-3.5 text-primary" aria-hidden="true" />
            <span>Café &amp; Uni Spaces</span>
          </NuxtLink>
          <span aria-hidden="true" class="text-border">·</span>
          <NuxtLink
            to="/airnotes"
            class="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground hover:underline"
          >
            <MapPin class="size-3.5 text-primary" aria-hidden="true" />
            <span>AirNotes</span>
          </NuxtLink>
          <span aria-hidden="true" class="text-border">·</span>
          <NuxtLink
            to="/host"
            class="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground hover:underline"
          >
            <span>Host Mode</span>
          </NuxtLink>
        </div>
      </div>

      <!-- Compact 3-Step Overview -->
      <aside class="lg:col-span-5">
        <section class="surface-card space-y-4 p-5 sm:p-6">
          <div class="space-y-1">
            <h3 class="font-display text-base font-bold text-foreground">How DropNote works</h3>
            <p class="text-xs text-muted-foreground">
              Three steps from hand-drawn DropCode or screen QR to live chat.
            </p>
          </div>

          <ol class="divide-y divide-border">
            <li
              v-for="step in HOW_IT_WORKS_STEPS"
              :key="step.num"
              class="flex items-start gap-3 py-3 first:pt-1 last:pb-1"
            >
              <span class="mt-0.5 font-mono text-xs font-bold text-primary tabular-nums">
                {{ step.num }}
              </span>
              <div class="min-w-0 space-y-0.5">
                <p class="text-xs font-semibold text-foreground">{{ step.title }}</p>
                <p class="text-xs leading-relaxed text-muted-foreground">{{ step.body }}</p>
              </div>
            </li>
          </ol>

          <div class="border-t border-border pt-3">
            <button
              type="button"
              class="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              @click="guideOpen = true"
            >
              <HelpCircle class="size-3.5 shrink-0" aria-hidden="true" />
              <span>How to draw a 4-corner DropCode</span>
              <ChevronRight class="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </section>

        <div class="mt-3 px-1">
          <NuxtLink
            to="/about"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
          >
            <span>About DropNote, safety &amp; help</span>
            <ChevronRight class="size-3.5 shrink-0" aria-hidden="true" />
          </NuxtLink>
        </div>
      </aside>
    </div>

    <!-- Mode Picker Sheet / Dialog -->
    <BaseModal
      :open="modePickerOpen"
      label="Choose how to drop a note"
      variant="sheet"
      panel-class="max-w-md space-y-4 p-5 sm:p-6"
      @close="modePickerOpen = false"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1">
          <h2 class="font-display text-lg font-bold text-foreground">Choose how to drop</h2>
          <p class="text-xs text-muted-foreground">
            Open the DropCode camera studio or create an instant Quick QR.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close mode picker"
          class="theme-motion grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          @click="modePickerOpen = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div class="space-y-2.5">
        <NuxtLink
          to="/drop/dropcode"
          class="theme-motion group flex min-h-20 items-center gap-3.5 rounded-2xl border border-primary/35 bg-primary/8 p-4 hover:border-primary hover:bg-primary/12"
          @click="modePickerOpen = false"
        >
          <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-soft">
            <PenTool class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1 space-y-0.5">
            <span class="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
              <span>DropCode</span>
              <span class="text-[11px] font-medium text-primary">· Hand-drawn camera capture</span>
              <span
                v-if="!authed"
                class="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground"
              >
                <Lock class="size-2.5" aria-hidden="true" />
                Sign in required
              </span>
            </span>
            <span class="block text-xs leading-relaxed text-muted-foreground">
              Draw 4 corners on paper, scan 3–5 angles, optionally lock via GPS / OpenStreetMap.
            </span>
          </span>
          <ChevronRight
            class="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </NuxtLink>

        <NuxtLink
          to="/drop/qr"
          class="theme-motion group flex min-h-20 items-center gap-3.5 rounded-2xl border border-border bg-secondary/50 p-4 hover:border-primary/40 hover:bg-secondary"
          @click="modePickerOpen = false"
        >
          <span class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-primary">
            <QrCode class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1 space-y-0.5">
            <span class="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
              <span>Quick QR / Link</span>
              <span class="text-[11px] font-medium text-muted-foreground">· On-screen only</span>
              <span
                v-if="!authed"
                class="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground"
              >
                <Lock class="size-2.5" aria-hidden="true" />
                Sign in required
              </span>
            </span>
            <span class="block text-xs leading-relaxed text-muted-foreground">
              Show an on-screen QR or link to open a live 48h chat (not recommended for printing —
              use DropCode for paper).
            </span>
          </span>
          <ChevronRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </NuxtLink>

        <NuxtLink
          :to="authed ? '/airnotes?compose=1' : '/airnotes'"
          class="theme-motion group flex min-h-20 items-center gap-3.5 rounded-2xl border border-border bg-secondary/50 p-4 hover:border-primary/40 hover:bg-secondary"
          @click="modePickerOpen = false"
        >
          <span class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-primary">
            <MapPin class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1 space-y-0.5">
            <span class="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
              <span>AirNote (GPS Drop)</span>
              <span class="text-[11px] font-medium text-muted-foreground">· Shy-friendly spot note</span>
            </span>
            <span class="block text-xs leading-relaxed text-muted-foreground">
              Leave a text note locked to this GPS spot (25m–1km) that unlocks only when someone walks there.
            </span>
          </span>
          <ChevronRight
            class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
            aria-hidden="true"
          />
        </NuxtLink>
      </div>
    </BaseModal>

    <!-- DropCode & QR Guide Drawer -->
    <BaseModal
      :open="guideOpen"
      label="DropCode & QR Guide"
      variant="sheet"
      panel-class="max-h-[85dvh] max-w-lg space-y-4 overflow-y-auto p-5 sm:p-6"
      @close="guideOpen = false"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1">
          <h2 class="font-display text-lg font-bold text-foreground">DropCode &amp; QR Guide</h2>
          <p class="text-xs text-muted-foreground">
            Draw 4 corner markers around your doodle so any camera locks on in seconds.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close guide"
          class="theme-motion grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          @click="guideOpen = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <MarkerGuide :default-expanded="true" />

      <div class="surface-card space-y-1.5 border-primary/25 bg-primary/5 p-3.5 text-xs">
        <p class="font-semibold text-foreground">On-screen QR &amp; accountability</p>
        <p class="leading-relaxed text-muted-foreground">
          DropNote QR codes are for <strong class="text-foreground">on-screen</strong> chat and
          contact sync only (like WhatsApp QR, without sharing your phone number)—not recommended to
          print or distribute, since unknown printed QRs risk phishing. Scanning in-app confirms the
          link comes from <strong class="text-foreground">dropnote.ch</strong>. Staying anonymous
          never means unaccountable: private email and on-device Passkey verification protect
          accounts against spam and abuse while staying hidden from other users.
        </p>
      </div>

      <div class="flex gap-2 pt-1">
        <NuxtLink
          to="/drop/dropcode"
          class="theme-motion flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft"
          @click="guideOpen = false"
        >
          <PenTool class="size-4" aria-hidden="true" />
          <span>Open DropCode Capture</span>
        </NuxtLink>
        <button
          type="button"
          class="theme-motion min-h-11 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="guideOpen = false"
        >
          Close
        </button>
      </div>
    </BaseModal>
  </AppShell>
</template>
