<script setup lang="ts">
import {
  ArrowRight,
  Clock,
  Lock,
  MapPin,
  PenTool,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from "lucide-vue-next";
import MarkerGuide from "~/components/drawcode/MarkerGuide.vue";
import AppShell from "~/components/matchbox/AppShell.vue";

useSeoMeta({
  title: "About & How It Works — DropNote",
  description:
    "How DropNote and hand-drawn DropCodes work, what to do if you received or found a blank card, privacy, and safety guidance.",
  ogTitle: "About DropNote — How DropNote & DropCodes Work",
  ogDescription:
    "Learn how DropNote turns hand-drawn DropCodes and venue Spaces into private conversations.",
});
</script>

<template>
  <AppShell
    title="About DropNote"
    subtitle="How DropNote & DropCodes work · Safety & Help"
    :back="{ to: '/', label: 'Drop' }"
  >
    <div class="space-y-6">
      <!-- Purpose & Concept -->
      <section class="surface-card space-y-3 p-5 sm:p-6">
        <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
          <Sparkles class="size-4" aria-hidden="true" />
          <span>What is DropNote?</span>
        </div>
        <h2 class="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          An analog-first way to start real-world conversations.
        </h2>
        <p class="text-sm leading-relaxed text-muted-foreground">
          DropNote (<strong class="text-foreground">dropnote.ch</strong>) is built for coffee shops,
          campuses, bookstores, concerts, and social gatherings. Leave or hand someone a physical
          <strong class="text-foreground">DropCode card</strong> with a short Note attached, or
          check into a local venue Space—without app store downloads, public follower feeds, or
          sharing your phone number upfront.
        </p>
      </section>

      <!-- Blank vs. Drawn Card Guide -->
      <section class="space-y-3">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Looking at a DropCode Card?
        </h2>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="surface-card space-y-2.5 border-primary/35 bg-primary/5 p-5">
            <div class="flex items-center gap-2">
              <span class="grid size-8 place-items-center rounded-xl bg-primary/15 text-primary">
                <ScanLine class="size-4" aria-hidden="true" />
              </span>
              <h3 class="font-display text-base font-bold text-foreground">
                1. Filled with a drawing? You got a Note!
              </h3>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              If someone drew a doodle, symbol, or sketch inside the 4 corner markers, they attached a
              private Note to that shape. Check the safety guidance below first, then tap
              <strong class="text-foreground">Scan</strong> on
              <strong class="text-foreground">dropnote.ch</strong> and point your camera at the
              drawing to read the Note and reply anonymously.
            </p>
          </div>

          <div class="surface-card space-y-2.5 p-5">
            <div class="flex items-center gap-2">
              <span class="grid size-8 place-items-center rounded-xl bg-secondary text-primary">
                <PenTool class="size-4" aria-hidden="true" />
              </span>
              <h3 class="font-display text-base font-bold text-foreground">
                2. Empty box? Drop your own Note!
              </h3>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              If the space in the middle of the 4 corner circles is blank, you can use the card
              yourself. Grab a dark pen, draw any recognizable shape inside the square, open
              <strong class="text-foreground">Drop a Note</strong> on
              <strong class="text-foreground">dropnote.ch</strong>, capture it, attach your Note,
              and hand or leave the card for someone nearby.
            </p>
          </div>
        </div>
      </section>

      <!-- How DropCodes Work + On-Screen QR Policy -->
      <section class="space-y-3">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="surface-card space-y-2.5 p-5">
            <h3 class="font-display text-base font-bold text-foreground">
              Why hand-drawn DropCodes on paper?
            </h3>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Unlike generic printed QR codes—where a bad actor can spoof a flyer and redirect phone
              cameras to malicious links—a hand-drawn <strong class="text-foreground">DropCode</strong>
              contains no URL at all. You always visit <strong class="text-foreground">dropnote.ch</strong>
              yourself and scan the drawing inside the app, keeping both senders and receivers safe
              from QR phishing.
            </p>
          </div>

          <div class="surface-card space-y-2.5 p-5">
            <h3 class="font-display text-base font-bold text-foreground">
              On-screen QR for live chats &amp; contacts only
            </h3>
            <p class="text-xs leading-relaxed text-muted-foreground">
              QR codes in DropNote are designed strictly for <strong class="text-foreground">on-screen</strong>
              connections—opening a quick chat or syncing contacts face-to-face (like WhatsApp QR,
              without exposing your phone number). Printing or distributing chat/contact QRs is not
              recommended, since unknown printed QRs risk phishing. Scanning in-app confirms the link
              was generated by <strong class="text-foreground">dropnote.ch</strong>.
            </p>
          </div>
        </div>

        <MarkerGuide :default-expanded="true" />
      </section>

      <!-- Privacy, Auto-Archive & Spaces -->
      <section class="space-y-3">
        <h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Privacy, Timing &amp; Spaces
        </h2>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="surface-card space-y-1.5 p-4">
            <div class="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <Clock class="size-4 text-primary" aria-hidden="true" />
              <span>Private Ephemeral Chats</span>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Chats stay open while you're talking. Inactive unkept chats move to Archive after 7
              days and delete after 30 days — tap <strong>Keep</strong> together to move a chat to
              Contacts where it stays until deleted. Unclaimed DropCodes stay valid for 30 days.
            </p>
          </div>

          <div class="surface-card space-y-1.5 p-4">
            <div class="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <Lock class="size-4 text-primary" aria-hidden="true" />
              <span>Privacy by Default</span>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Built around data minimization: no real-name profiles, anonymous device keys for quick
              notes/replies, and coarse (~1.1 km) optional location locks—never pinpoint coordinates.
            </p>
          </div>

          <div class="surface-card space-y-1.5 p-4">
            <div class="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <MapPin class="size-4 text-primary" aria-hidden="true" />
              <span>Venue Spaces &amp; Host Mode</span>
            </div>
            <p class="text-xs leading-relaxed text-muted-foreground">
              Cafés, libraries, and event hosts can run live QR Spaces with symmetric pause (leaving
              or pausing hides your presence immediately).
            </p>
          </div>
        </div>
      </section>

      <!-- Safety & Age Requirement -->
      <section
        class="surface-card space-y-2.5 border-rose-500/35 bg-rose-500/10 p-5 text-sm"
      >
        <div class="flex items-center gap-2 font-display text-base font-bold text-foreground">
          <ShieldCheck class="size-5 shrink-0 text-rose-500" aria-hidden="true" />
          <span>Age Requirement &amp; Your Safety</span>
        </div>
        <p class="text-xs leading-relaxed text-foreground">
          <strong>You have to be 18 years old and above to use dropnote.ch.</strong>
        </p>
        <p class="text-xs leading-relaxed text-muted-foreground">
          Receiving a card never creates any obligation to scan it or reply. If you do not know or
          trust who gave you a card, or if you ever feel uncomfortable or unsafe, simply
          <strong class="text-foreground">throw the card away</strong> or
          <strong class="text-foreground">leave and report the chat</strong> immediately.
        </p>
        <p class="text-xs leading-relaxed text-muted-foreground">
          <strong class="text-foreground">Anonymous does not mean unaccountable:</strong> report
          and block controls work immediately, and private email and on-device Passkey verification
          (never shown to other users) help stop spam and irresponsible behavior.
        </p>
      </section>

      <!-- Bottom Quick Links -->
      <div class="flex flex-wrap items-center gap-2.5 pt-1">
        <NuxtLink
          to="/scan"
          class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
        >
          <ScanLine class="size-3.5" aria-hidden="true" />
          <span>Scan a DropCode</span>
        </NuxtLink>
        <NuxtLink
          to="/"
          class="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <span>Drop a Note</span>
          <ArrowRight class="size-3.5" aria-hidden="true" />
        </NuxtLink>
      </div>
    </div>
  </AppShell>
</template>
