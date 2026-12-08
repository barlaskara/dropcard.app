<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { Copy, Share2, MessageCircle, UserPlus, Check, Pencil, Lock } from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import SparkCodeDisplay from "~/components/drawcode/SparkCodeDisplay.vue";
import SectionHeader from "~/components/matchbox/SectionHeader.vue";
import { apiClient } from "~/adapters/web/apiClient";
import { getAnonToken } from "~/utils/anon";
import {
  isExpiredOrMissingError,
  isNetworkOfflineError,
  sanitizeErrorMessage,
} from "~/utils/sanitize-error";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { getCurrentCoords } from "~/composables/useGeolocation";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { normalizeNoteLabel, type ContactResolveOutput } from "@dropnote/contracts";

type Resolved = ContactResolveOutput;

const route = useRoute();
const shortId = computed(() => String(route.params.shortId ?? ""));

useSeoMeta({
  title: () => `DropNote · ${shortId.value}`,
  description: "Open this DropNote Note.",
  robots: "noindex",
});

const isOnline = useOnlineStatus();
const url = ref("");
const { copied, copyText } = useCopyFeedback(1500);
const busy = ref(false);
const loadingResolve = ref(false);
const offlineError = ref(false);
const expiredError = ref(false);
const err = ref<string | null>(null);
const resolved = ref<Resolved | null>(null);
const sent = ref(false);
const isEditingNote = ref(false);
const editNoteDraft = ref("");
const savingNote = ref(false);

function openEditNoteModal() {
  editNoteDraft.value = resolved.value?.message || "";
  isEditingNote.value = true;
}

async function handleSaveEditedNote() {
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to update your secret note.");
    return;
  }
  const trimmed = editNoteDraft.value.trim();
  if (!trimmed || savingNote.value || !resolved.value) return;
  savingNote.value = true;
  try {
    const res = await apiClient.notes.update({
      shortId: shortId.value,
      message: trimmed,
      anonToken: getAnonToken() || undefined,
    });
    if (res.success) {
      resolved.value.message = res.message;
      isEditingNote.value = false;
      toast.success("Secret note updated!");
    }
  } catch (e: unknown) {
    toast.error(sanitizeErrorMessage(e, "Failed to update note."));
  } finally {
    savingNote.value = false;
  }
}

const { ready } = useDeviceIdentity();

onMounted(() => {
  url.value = `${window.location.origin}/n/${shortId.value}`;
});

watch(shortId, (id) => {
  if (typeof window !== "undefined") {
    url.value = `${window.location.origin}/n/${id}`;
  }
});

async function resolveCode(id: string) {
  if (!id) return;
  loadingResolve.value = true;
  err.value = null;
  offlineError.value = false;
  expiredError.value = false;
  try {
    const info = await apiClient.contacts.resolve({
      shortId: id,
      anonToken: getAnonToken() || undefined,
    });
    if (shortId.value === id) {
      resolved.value = info;
    }
  } catch (e: unknown) {
    if (shortId.value !== id) return;
    if (!isOnline.value || isNetworkOfflineError(e)) {
      offlineError.value = true;
      err.value = sanitizeErrorMessage(e, "You are currently offline.");
    } else if (isExpiredOrMissingError(e)) {
      expiredError.value = true;
      err.value = sanitizeErrorMessage(e, "This Note has expired or is no longer available.");
    } else {
      err.value = sanitizeErrorMessage(e, "Could not read that code.");
    }
  } finally {
    if (shortId.value === id) {
      loadingResolve.value = false;
    }
  }
}

async function retryOfflineResolve() {
  loadingResolve.value = true;
  try {
    const ok = await checkConnection();
    if (!ok) {
      toast.error("Still offline — check your mobile data or Wi-Fi.");
      return;
    }
    await resolveCode(shortId.value);
  } finally {
    loadingResolve.value = false;
  }
}

watch(
  [ready, shortId],
  ([isReady, id]) => {
    if (!isReady || !id) return;
    void resolveCode(id);
  },
  { immediate: true },
);

watch(isOnline, (online, prev) => {
  if (online && prev === false && resolved.value === null && ready.value && shortId.value) {
    void resolveCode(shortId.value);
  }
});

async function openChat() {
  if (busy.value) return;
  if (resolved.value?.kind === "note" && resolved.value.existingChatId) {
    await navigateTo(`/chat/${resolved.value.existingChatId}`);
    return;
  }
  busy.value = true;
  err.value = null;
  try {
    let coords: { lat: number; lng: number } | null = null;
    if (resolved.value?.locationLocked) {
      coords = await getCurrentCoords({ maximumAge: 15000 });
    }
    const res = await apiClient.notes.claim({
      shortId: shortId.value,
      anonToken: getAnonToken() || undefined,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
    });
    await navigateTo(`/chat/${res.chatId}`);
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not open chat.", {
      expiredMessage: "This Note has expired or has already been claimed.",
    });
  } finally {
    busy.value = false;
  }
}

async function sendConnect() {
  if (busy.value) return;
  if (!isOnline.value) {
    err.value = "You are currently offline. Connect to send a connect request.";
    return;
  }
  busy.value = true;
  err.value = null;
  try {
    const res = await apiClient.contacts.request({
      shortId: shortId.value,
      anonToken: getAnonToken() || undefined,
    });
    if (res.status === "connected" && res.chatId) {
      await navigateTo(`/chat/${res.chatId}`);
      return;
    }
    sent.value = true;
  } catch (e) {
    err.value = sanitizeErrorMessage(e, "Could not send the request.");
  } finally {
    busy.value = false;
  }
}

function copy() {
  void copyText(url.value);
}

async function share() {
  if (!navigator.share) {
    copy();
    return;
  }
  try {
    await navigator.share({ title: "DropNote Note", text: "Scan to chat", url: url.value });
  } catch {
    /* dismissed */
  }
}

const isMyContactCode = computed(() => resolved.value?.kind === "contact" && resolved.value.mine);
const isUnavailableToViewer = computed(
  () =>
    resolved.value?.kind === "note" &&
    Boolean(resolved.value.claimLimitReached || resolved.value.locked) &&
    !resolved.value.existingChatId &&
    !resolved.value.mine,
);
</script>

<template>
  <!-- Personal contact code opened as a link -->
  <section
    v-if="resolved?.kind === 'contact' && !resolved.mine"
    class="px-6 pt-5 pb-28 max-w-md mx-auto"
  >
    <div class="mb-5 flex items-center">
      <BackButton label="Back" fallback="/" />
    </div>
    <div v-if="sent" class="text-center">
      <Check class="size-10 text-flare mx-auto mb-4" />
      <h1 class="font-display text-2xl mb-2">Request sent</h1>
      <p class="text-sm text-ink-muted text-pretty">
        Once they accept, the chat shows up in your contacts — with no countdown.
      </p>
      <NuxtLink
        to="/chats"
        class="mt-6 inline-flex bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
      >
        Go to chats
      </NuxtLink>
    </div>

    <template v-else>
      <SectionHeader
        eyebrow="Personal code"
        title="Connect with this person?"
        subtitle="Contacts have no countdown — the chat stays as long as you keep talking."
      />
      <div class="bg-embers ring-1 ring-flare/20 rounded-3xl p-6 text-center">
        <UserPlus class="size-8 text-flare mx-auto mb-3" />
        <p class="font-display text-lg">
          {{ resolved.displayName ?? `Someone · ${shortId}` }}
        </p>
        <button
          type="button"
          :disabled="busy"
          class="mt-6 w-full bg-flare text-night py-3 rounded-xl font-semibold text-sm font-display disabled:opacity-60"
          @click="sendConnect"
        >
          {{ busy ? "Sending…" : "Send connect request" }}
        </button>
      </div>
    </template>

    <p v-if="err" class="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
      {{ err }}
    </p>
  </section>

  <!-- Drop Note or own contact code -->
  <section v-else class="px-6 pt-5 pb-28">
    <div class="max-w-md mx-auto">
      <div class="mb-5 flex items-center">
        <BackButton label="Back" fallback="/" />
      </div>
      <OfflineFallbackCard
        v-if="resolved === null && (!isOnline || offlineError)"
        title="You are currently offline"
        description="Opening or unlocking a shared Note link requires an internet connection."
        :retrying="loadingResolve"
        @retry="retryOfflineResolve"
      />

      <div
        v-else-if="resolved === null && err"
        class="surface-card space-y-3 p-8 text-center"
      >
        <p class="text-xs font-semibold uppercase tracking-widest text-primary">
          {{ expiredError ? "Note unavailable" : "Couldn't open Note" }}
        </p>
        <h2 class="font-display text-xl font-bold text-foreground">{{ err }}</h2>
        <div class="flex flex-wrap justify-center gap-2 pt-2">
          <button
            v-if="!expiredError"
            type="button"
            class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
            @click="resolveCode(shortId)"
          >
            Try again
          </button>
          <NuxtLink
            to="/scan"
            class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Open Scanner
          </NuxtLink>
        </div>
      </div>

      <div
        v-else-if="resolved === null"
        class="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center"
      >
        <div class="size-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p class="text-xs font-medium text-muted-foreground">Loading Note…</p>
      </div>

      <div
        v-else-if="isUnavailableToViewer"
        class="surface-card space-y-4 border-2 border-amber-500/45 p-8 text-center"
      >
        <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
          <Lock class="size-7" aria-hidden="true" />
        </div>
        <div class="space-y-1.5">
          <p class="text-xs font-bold uppercase tracking-widest text-amber-500">
            {{ resolved?.locked ? "Note Locked" : "Already Claimed" }}
          </p>
          <h2 class="font-display text-xl font-bold text-foreground">
            {{
              resolved?.locked
                ? "This Note is locked"
                : "This card has already reached its claim limit"
            }}
          </h2>
          <p class="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
            <template v-if="resolved?.locked">
              The creator locked this Note, so it cannot open any new chats.
            </template>
            <template v-else>
              Someone already scanned and claimed this Note
              <template v-if="resolved?.claimLimit != null">
                ({{ resolved.claimsUsed ?? resolved.claimLimit }}/{{ resolved.claimLimit }}
                {{ resolved.claimLimit === 1 ? "slot" : "slots" }})
              </template>
              . If you already opened this chat on this device, check your Chats tab.
            </template>
          </p>
        </div>
        <div class="flex flex-wrap justify-center gap-2 pt-2">
          <NuxtLink
            to="/chats"
            class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            Go to Chats
          </NuxtLink>
          <NuxtLink
            to="/scan"
            class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Open Scanner
          </NuxtLink>
        </div>
      </div>

      <SparkCodeDisplay
        v-else-if="resolved?.kind === 'note' && resolved.doodleHex"
        :short-id="shortId"
        :doodle-hex="resolved.doodleHex"
        :title="normalizeNoteLabel(resolved.label)"
        :message="resolved.message"
      />

      <template v-else>
        <div class="relative bg-ink text-night rounded-[32px] p-8 shadow-2xl flex flex-col items-center overflow-hidden">
          <div class="grain-overlay absolute inset-0" />
          <div class="absolute top-4 left-1/2 -translate-x-1/2 w-12 h-1 bg-night/10 rounded-full" />

          <div class="mb-5 text-center mt-2">
            <p class="font-display text-xl uppercase tracking-tighter">DropNote · {{ shortId }}</p>
            <p class="text-[10px] uppercase font-medium text-night/40 tracking-[0.2em] mt-1">
              {{ isMyContactCode ? "Personal · permanent" : "Ephemeral · 48h" }}
            </p>
          </div>

          <div class="mb-7">
            <QRCodeView :value="url || `https://dropnote.ch/n/${shortId}`" :size="240" />
          </div>

          <p class="font-display text-sm text-night/60 mb-1 break-all text-center">{{ url }}</p>
        </div>

        <div class="flex gap-2 mt-4">
          <button
            type="button"
            class="flex-1 bg-embers text-ink py-2.5 rounded-xl text-sm font-medium ring-1 ring-white/10 flex items-center justify-center gap-2"
            @click="copy"
          >
            <Copy class="size-4" />
            {{ copied ? "Copied" : "Copy link" }}
          </button>
          <button
            type="button"
            class="flex-1 bg-embers text-ink py-2.5 rounded-xl text-sm font-medium ring-1 ring-white/10 flex items-center justify-center gap-2"
            @click="share"
          >
            <Share2 class="size-4" />
            Share
          </button>
        </div>
      </template>

      <div v-if="resolved?.mine && resolved?.kind === 'note'" class="mt-3 text-center">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground hover:bg-secondary/80"
          @click="openEditNoteModal"
        >
          <Pencil class="size-3.5 text-primary" aria-hidden="true" />
          <span>Edit Secret Note</span>
        </button>
      </div>

      <p v-if="resolved && err" class="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
        {{ err }}
      </p>

      <template v-if="resolved && !isMyContactCode && !isUnavailableToViewer">
        <div
          v-if="resolved.existingChatId"
          class="mt-4 rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-center text-xs text-foreground"
        >
          <template v-if="resolved.mine && resolved.claimLimitReached">
            Claim limit reached
            <template v-if="resolved.claimLimit != null">
              ({{ resolved.claimsUsed ?? resolved.claimLimit }}/{{ resolved.claimLimit }})
            </template>
            — open your chat below.
          </template>
          <template v-else>
            You already have an open chat for this Note.
          </template>
        </div>

        <button
          type="button"
          :disabled="busy || !isOnline"
          class="mt-4 w-full bg-flare text-night py-3.5 rounded-xl font-semibold flex items-center justify-center gap-2 ring-2 ring-flare/20 hover:ring-flare/40 transition-all font-display disabled:opacity-60"
          @click="openChat"
        >
          <MessageCircle class="size-4" />
          {{
            busy
              ? "Opening…"
              : !isOnline
                ? "Connect to open chat"
                : resolved.existingChatId
                  ? "Open Existing Chat"
                  : "Open the chat"
          }}
        </button>

        <div v-if="!resolved.existingChatId" class="mt-6 text-center">
          <span
            class="inline-flex items-center gap-2 rounded-full bg-pulse/10 px-3 py-1 text-xs font-medium font-display text-pulse ring-1 ring-pulse/20"
          >
            <span class="size-1.5 rounded-full bg-pulse" />
            48h chat starts when you open it
          </span>
        </div>
      </template>

      <div v-if="resolved && !isUnavailableToViewer" class="mt-4 text-center">
        <NuxtLink
          to="/chats"
          class="inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          Go to Chats
        </NuxtLink>
      </div>

      <p v-if="resolved && !isUnavailableToViewer" class="text-center text-[11px] text-ink-dim mt-6 leading-relaxed">
        {{
          isMyContactCode
            ? "This is your personal code. Anyone who scans it asks to become a contact — no countdown once you accept."
            : resolved?.doodleHex
              ? "Show this DropCode (or switch to QR Code). Anyone who scans joins an anonymous 48h chat."
              : "Show this screen, or share the link. Anyone who scans joins an anonymous chat."
        }}
      </p>
    </div>

    <BaseModal
      :open="isEditingNote"
      label="Edit Secret Note"
      variant="dialog"
      panel-class="max-w-md p-5 space-y-4"
      @close="isEditingNote = false"
    >
      <div class="space-y-1">
        <h3 class="font-display text-base font-bold text-foreground">Edit Secret Note</h3>
        <p class="text-xs text-muted-foreground">
          Update the secret note revealed when someone unlocks this Note.
        </p>
      </div>
      <div class="space-y-1.5">
        <textarea
          v-model="editNoteDraft"
          rows="4"
          maxlength="280"
          placeholder="Write your secret note…"
          class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
        />
        <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
          <span>Max 280 characters</span>
          <span>{{ editNoteDraft.length }}/280</span>
        </div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-border">
        <button
          type="button"
          class="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          @click="isEditingNote = false"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="!editNoteDraft.trim() || savingNote"
          class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          @click="handleSaveEditedNote"
        >
          {{ savingNote ? "Saving…" : "Save Note" }}
        </button>
      </div>
    </BaseModal>
  </section>
</template>
