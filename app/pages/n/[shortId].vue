<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { Copy, Printer, Share2, MessageCircle, UserPlus, Check } from "lucide-vue-next";
import CountdownBadge from "~/components/CountdownBadge.vue";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import SparkCodeDisplay from "~/components/drawcode/SparkCodeDisplay.vue";
import SectionHeader from "~/components/matchbox/SectionHeader.vue";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useCopyFeedback } from "~/composables/useCopyFeedback";

interface Resolved {
  kind: "note" | "contact";
  mine: boolean;
  displayName: string | null;
  message: string | null;
  label: string | null;
  doodleHex: string | null;
  expiresAt: string | null;
}

const route = useRoute();
const router = useRouter();
const shortId = computed(() => String(route.params.shortId ?? ""));

useHead(() => ({
  title: `Matchbox · ${shortId.value}`,
  meta: [
    { name: "description", content: "Open this matchbox spark." },
    { name: "robots", content: "noindex" },
  ],
}));

const url = ref("");
const { copied, copyText } = useCopyFeedback(1500);
const busy = ref(false);
const err = ref<string | null>(null);
const resolved = ref<Resolved | null>(null);
const sent = ref(false);

const { ready } = useDeviceIdentity();

onMounted(() => {
  url.value = `${window.location.origin}/n/${shortId.value}`;
});

watch(shortId, (id) => {
  if (typeof window !== "undefined") {
    url.value = `${window.location.origin}/n/${id}`;
  }
});

watch(
  [ready, shortId],
  ([isReady, id], _old, onCleanup) => {
    if (!isReady || !id) return;
    let alive = true;
    onCleanup(() => {
      alive = false;
    });
    apiPost<Resolved>("/api/contacts/resolve", {
      shortId: id,
      anonToken: getAnonToken() || undefined,
    })
      .then((info) => {
        if (alive) resolved.value = info;
      })
      .catch((e: unknown) => {
        if (alive) err.value = e instanceof Error ? e.message : "Could not read that code.";
      });
  },
  { immediate: true },
);

async function openChat() {
  if (busy.value) return;
  busy.value = true;
  err.value = null;
  try {
    const res = await apiPost<{ chatId: string }>("/api/sparks/claim", {
      shortId: shortId.value,
      anonToken: getAnonToken(),
    });
    await router.push(`/chat/${res.chatId}`);
  } catch (e) {
    err.value = e instanceof Error ? e.message : "Could not open chat.";
  } finally {
    busy.value = false;
  }
}

async function sendConnect() {
  if (busy.value) return;
  busy.value = true;
  err.value = null;
  try {
    const res = await apiPost<{ status: string; chatId?: string }>("/api/contacts/request", {
      shortId: shortId.value,
      anonToken: getAnonToken() || undefined,
    });
    if (res.status === "connected" && res.chatId) {
      await router.push(`/chat/${res.chatId}`);
      return;
    }
    sent.value = true;
  } catch (e) {
    err.value = e instanceof Error ? e.message : "Could not send the request.";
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
    await navigator.share({ title: "Matchbox spark", text: "Scan to chat", url: url.value });
  } catch {
    /* dismissed */
  }
}

function printPage() {
  window.print();
}

const isMyContactCode = computed(() => resolved.value?.kind === "contact" && resolved.value.mine);
const expiresAt = computed(
  () => resolved.value?.expiresAt ?? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
);
</script>

<template>
  <!-- Personal contact code opened as a link -->
  <section
    v-if="resolved?.kind === 'contact' && !resolved.mine"
    class="px-6 pt-16 pb-28 max-w-md mx-auto"
  >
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

  <!-- Spark note or own contact code -->
  <section v-else class="px-6 pt-16 pb-28">
    <div class="max-w-md mx-auto">
      <div
        v-if="resolved === null && !err"
        class="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center"
      >
        <div class="size-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p class="text-xs font-medium text-muted-foreground">Loading spark…</p>
      </div>

      <SparkCodeDisplay
        v-else-if="resolved?.kind === 'note' && resolved.doodleHex"
        :short-id="shortId"
        :doodle-hex="resolved.doodleHex"
        :title="resolved.label"
        :message="resolved.message"
      />

      <template v-else>
        <div class="relative bg-ink text-night rounded-[32px] p-8 shadow-2xl flex flex-col items-center overflow-hidden">
          <div class="grain-overlay absolute inset-0" />
          <div class="absolute top-4 left-1/2 -translate-x-1/2 w-12 h-1 bg-night/10 rounded-full" />

          <div class="mb-5 text-center mt-2">
            <p class="font-display text-xl uppercase tracking-tighter">Matchbox · {{ shortId }}</p>
            <p class="text-[10px] uppercase font-medium text-night/40 tracking-[0.2em] mt-1">
              {{ isMyContactCode ? "Personal · permanent" : "Ephemeral · 48h" }}
            </p>
          </div>

          <div class="mb-7">
            <QRCodeView :value="url || `https://matchbox.local/n/${shortId}`" :size="240" />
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
          <button
            type="button"
            class="bg-embers text-ink py-2.5 px-3 rounded-xl text-sm font-medium ring-1 ring-white/10"
            aria-label="Print"
            @click="printPage"
          >
            <Printer class="size-4" />
          </button>
        </div>
      </template>

      <p v-if="err" class="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
        {{ err }}
      </p>

      <template v-if="!isMyContactCode">
        <button
          type="button"
          :disabled="busy"
          class="mt-4 w-full bg-flare text-night py-3.5 rounded-xl font-semibold flex items-center justify-center gap-2 ring-2 ring-flare/20 hover:ring-flare/40 transition-all font-display disabled:opacity-60"
          @click="openChat"
        >
          <MessageCircle class="size-4" />
          {{ busy ? "Opening…" : "Open the chat" }}
        </button>

        <div class="mt-6 text-center">
          <CountdownBadge :expires-at="expiresAt" />
        </div>
      </template>

      <p class="text-center text-[11px] text-ink-dim mt-6 leading-relaxed">
        {{
          isMyContactCode
            ? "This is your personal code. Anyone who scans it asks to become a contact — no countdown once you accept."
            : resolved?.doodleHex
              ? "Show the Paper DrawCode (or switch to QR Code). Anyone who scans joins an anonymous 48h chat."
              : "Show this screen, or share the link. Anyone who scans joins an anonymous chat."
        }}
      </p>
    </div>
  </section>
</template>
