<script setup lang="ts">
import { ref, computed } from "vue";
import { ArrowRight, QrCode, WifiOff } from "lucide-vue-next";
import { validateTextNoLinks } from "@dropnote/contracts";
import AppShell from "~/components/matchbox/AppShell.vue";
import LocationLockCard from "~/components/matchbox/LocationLockCard.vue";
import DropAuthGate from "~/components/drawcode/DropAuthGate.vue";
import DropConfirmedView from "~/components/drawcode/DropConfirmedView.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { getAnonToken } from "~/utils/anon";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { useAuthed } from "~/composables/useAuthed";
import { useLocationLock } from "~/features/location/useLocationLock";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Quick QR / Link — DropNote",
  description:
    "Create an instant screen QR and shareable link backed by an anonymous 48h chat with optional GPS or OpenStreetMap Location Lock.",
});

type Stage = "compose" | "confirmed";

const { authed, ready: authReady } = useAuthed();
const isOnline = useOnlineStatus();
const stage = ref<Stage>("compose");
const message = ref("");
const claimLimit = ref(1);
const busy = ref(false);
const error = ref<string | null>(null);

const {
  pinLocation,
  radiusM,
  locationLabel,
  geoStatus,
  geoCoords,
  geoSource,
  geoError,
  pinPayload,
  requestGps: handleRequestGps,
  selectOsmLocation: handleSelectOsmLocation,
  togglePinLocation: handleTogglePinLocation,
  resetLocationLock,
} = useLocationLock({
  onClearError: () => {
    error.value = null;
  },
});

const createdDrop = ref<{
  shortId: string;
  message: string;
  chatId?: string | null;
} | null>(null);

async function handleCreateQrNote() {
  if (busy.value) return;
  const trimmed = message.value.trim();
  if (!trimmed) {
    error.value = "Write a short message before creating this QR Note.";
    return;
  }
  const linkCheck = validateTextNoLinks(trimmed);
  if (!linkCheck.ok) {
    error.value = linkCheck.message;
    return;
  }
  if (!isOnline.value) {
    error.value =
      "You are currently offline. Your draft stays ready on this screen — reconnect to create and share this Note.";
    return;
  }
  if (pinLocation.value && !geoCoords.value) {
    error.value =
      "Pin your GPS location or choose an address from OpenStreetMap, or turn off Location Lock.";
    return;
  }

  busy.value = true;
  error.value = null;

  const { lat: activeLat, lng: activeLng, radiusM: activeRadius, locationLabel: activeLocLabel } =
    pinPayload.value;

  try {
    const token = getAnonToken();
    const row = await apiClient.notes.create({
      message: trimmed,
      claimLimit: claimLimit.value,
      anonToken: token || undefined,
      lat: activeLat ?? null,
      lng: activeLng ?? null,
      radiusM: activeRadius ?? null,
      locationLabel: activeLocLabel ?? null,
    });

    const createdShortId = row?.short_id;
    const createdChatId = typeof row?.chatId === "string" ? row.chatId : null;
    if (!createdShortId) {
      throw new Error("Could not register your Note in the database.");
    }

    createdDrop.value = {
      shortId: createdShortId,
      message: trimmed,
      chatId: createdChatId,
    };

    stage.value = "confirmed";
  } catch (e: unknown) {
    error.value = sanitizeErrorMessage(e, "Could not create your Note.", {
      offlineMessage:
        "You are currently offline. Your draft stays ready on this screen — reconnect to create and share this Note.",
    });
  } finally {
    busy.value = false;
  }
}

const pageSubtitle = computed(() =>
  stage.value === "confirmed"
    ? "Pending chat opened — ready to scan or share"
    : "Instant screen QR & shareable 48h chat link",
);
</script>

<template>
  <AppShell title="Quick QR / Link" :subtitle="pageSubtitle" :back="{ to: '/', label: 'Drop' }">
    <div v-if="!authReady" class="surface-card mx-auto max-w-md space-y-3 p-8 text-center">
      <div class="mx-auto size-10 animate-pulse rounded-2xl bg-primary/15" />
      <p class="text-xs text-muted-foreground">Checking your verification status…</p>
    </div>

    <DropAuthGate v-else-if="!authed" next-path="/drop/qr" />

    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div class="space-y-4 lg:col-span-7">
        <div
          v-if="!isOnline && stage !== 'confirmed'"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <WifiOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p class="leading-relaxed">
            You&apos;re offline — your draft stays ready here, and you can publish this QR Note as
            soon as you reconnect.
          </p>
        </div>

        <div v-if="stage === 'compose'" class="surface-card space-y-4 p-5">
          <div class="space-y-1">
            <h2 class="font-display text-base font-bold text-foreground">Quick QR / Link Note</h2>
            <p class="text-xs text-muted-foreground">
              Write a short opener to show an <strong class="text-foreground">on-screen QR</strong>
              or shareable link for a live 48h chat (not recommended for paper printing — use
              DropCode for printed cards).
            </p>
          </div>

          <div class="space-y-1.5">
            <label for="quick-note-message" class="block text-xs font-bold text-foreground">
              Secret Note
            </label>
            <textarea
              id="quick-note-message"
              v-model="message"
              rows="3"
              maxlength="200"
              placeholder="You had the coolest jacket at the coffee bar — say hi if you want!"
              class="w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
            />
            <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
              <span>48h chat starts when scanned · valid 7d</span>
              <span>{{ message.length }}/200</span>
            </div>
          </div>

          <div class="space-y-1.5">
            <span class="block text-xs font-semibold text-muted-foreground">Who can join</span>
            <div class="flex gap-2">
              <button
                v-for="lim in [1, 3, 10]"
                :key="lim"
                type="button"
                :class="
                  cn(
                    'theme-motion min-h-10 flex-1 rounded-xl border text-xs font-bold',
                    claimLimit === lim
                      ? 'border-primary bg-primary text-primary-foreground shadow-soft'
                      : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
                  )
                "
                @click="claimLimit = lim"
              >
                {{ lim === 1 ? "1 person" : `${lim} people` }}
              </button>
            </div>
          </div>

          <LocationLockCard
            v-model:radius-m="radiusM"
            v-model:location-label="locationLabel"
            :pin-location="pinLocation"
            :geo-status="geoStatus"
            :geo-coords="geoCoords"
            :geo-source="geoSource"
            :geo-error="geoError"
            description="Require scanners to be physically nearby via GPS or OpenStreetMap to unlock this Note."
            @toggle-pin-location="handleTogglePinLocation"
            @request-gps="handleRequestGps()"
            @select-osm-location="handleSelectOsmLocation"
          />

          <div
            v-if="error"
            class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          >
            {{ error }}
          </div>

          <button
            type="button"
            :disabled="busy || !message.trim() || (pinLocation && !geoCoords)"
            class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lift disabled:opacity-50 active:scale-[0.98]"
            @click="handleCreateQrNote"
          >
            <span>{{ busy ? "Creating Note…" : "Create QR Note" }}</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </button>
        </div>

        <DropConfirmedView
          v-if="stage === 'confirmed' && createdDrop"
          :short-id="createdDrop.shortId"
          hex=""
          :message="createdDrop.message"
          :pin-location="pinLocation"
          :has-coords="Boolean(geoCoords)"
          :radius-m="radiusM"
          :location-label="locationLabel"
          :chat-id="createdDrop.chatId"
          :can-open-chat="true"
          @open-chat="
            createdDrop.chatId
              ? navigateTo(`/chat/${createdDrop.chatId}`)
              : navigateTo('/chats')
          "
          @reset-new="
            message = '';
            resetLocationLock();
            createdDrop = null;
            stage = 'compose';
          "
        />
      </div>

      <aside class="space-y-4 lg:col-span-5">
        <div class="surface-card space-y-2 border-primary/25 bg-primary/5 p-4 text-xs text-muted-foreground">
          <p class="font-semibold text-foreground">On-screen QR only · Why it matters</p>
          <p class="leading-relaxed">
            Chat and contact QRs are meant for <strong class="text-foreground">on-screen</strong>
            sharing—similar to WhatsApp QR, while keeping your phone number private. Printing or
            handing out QRs is not recommended because unknown printed QRs risk phishing. Scanning in
            DropNote confirms the link comes from <strong class="text-foreground">dropnote.ch</strong>,
            and private email and on-device Passkey verification help prevent spam and abuse.
          </p>
        </div>

        <div class="surface-card space-y-2.5 p-4 text-xs text-muted-foreground">
          <div class="flex items-center gap-2 text-foreground">
            <QrCode class="size-4 text-primary" aria-hidden="true" />
            <p class="font-semibold">Prefer a hand-drawn DropCode?</p>
          </div>
          <p class="leading-relaxed">
            Switch to the dedicated DropCode camera studio to scan a 4-corner doodle instead of
            showing a screen QR.
          </p>
          <NuxtLink
            to="/drop/dropcode"
            class="theme-motion inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Switch to DropCode Capture
          </NuxtLink>
        </div>
      </aside>
    </div>
  </AppShell>
</template>
