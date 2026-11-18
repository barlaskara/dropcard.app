<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { Check, Smartphone, RefreshCw } from "lucide-vue-next";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { apiPost } from "~/utils/api";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import SectionHeader from "~/components/matchbox/SectionHeader.vue";

useHead({
  title: "Matchbox · Link another device",
  meta: [
    {
      name: "description",
      content:
        "Scan one code to carry your Matchbox chats and contacts to a second phone — no account required.",
    },
    { property: "og:title", content: "Matchbox · Link another device" },
    {
      property: "og:description",
      content: "Pair a second phone to the same anonymous identity in three steps.",
    },
    { name: "robots", content: "noindex" },
  ],
});

const anonToken = useAnonToken();
const { ready, deviceId } = useDeviceIdentity();

const code = ref<string | null>(null);
const pairUrl = ref<string | null>(null);
const state = ref<"waiting" | "paired" | "expired" | "error">("waiting");
const error = ref<string | null>(null);
const nonce = ref(0);

const STEPS = [
  "Open Matchbox on the other phone.",
  "Point its camera at this code, or type it under Scan.",
  "Confirm the link — your chats appear there instantly.",
];

watch(
  [ready, deviceId, anonToken, nonce],
  ([isReady, devId, token], _old, onCleanup) => {
    if (!isReady || !devId) return;
    let alive = true;
    onCleanup(() => {
      alive = false;
    });
    code.value = null;
    pairUrl.value = null;
    state.value = "waiting";
    error.value = null;

    apiPost<{ code: string }>("/api/pairing/create", {
      anonToken: token || undefined,
    })
      .then((res) => {
        if (!alive) return;
        code.value = res.code;
        pairUrl.value = `${window.location.origin}/pair/${res.code}`;
      })
      .catch((e: unknown) => {
        if (!alive) return;
        state.value = "error";
        error.value = e instanceof Error ? e.message : "Could not create a pairing code.";
      });
  },
  { immediate: true },
);

let pollId: ReturnType<typeof setInterval> | null = null;

watch(
  [code, state],
  ([c, s]) => {
    if (pollId) {
      clearInterval(pollId);
      pollId = null;
    }
    if (!c || s !== "waiting") return;
    pollId = setInterval(() => {
      apiPost<{ status: string }>("/api/pairing/status", { code: c })
        .then((res) => {
          if (res.status === "paired") state.value = "paired";
          else if (res.status === "expired") state.value = "expired";
        })
        .catch(() => {});
    }, 3000);
  },
  { immediate: true },
);

onUnmounted(() => {
  if (pollId) clearInterval(pollId);
});
</script>

<template>
  <section class="px-6 pt-16 pb-28 max-w-md mx-auto">
    <SectionHeader
      eyebrow="Sync"
      title="Link another device"
      subtitle="Carry your chats and contacts to a second phone. Still no account needed."
    />

    <div
      v-if="state === 'paired'"
      class="bg-embers ring-1 ring-flare/20 rounded-3xl p-8 text-center"
    >
      <Check class="size-10 text-flare mx-auto mb-4" />
      <h2 class="font-display text-xl mb-2">Devices linked</h2>
      <p class="text-sm text-ink-muted text-pretty">
        Your other phone now sees the same chats and contacts. Both devices keep working
        independently.
      </p>
      <NuxtLink
        to="/chats"
        class="mt-6 inline-flex bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
      >
        Back to chats
      </NuxtLink>
    </div>

    <template v-else>
      <ol class="space-y-2 mb-6">
        <li v-for="(step, i) in STEPS" :key="step" class="flex gap-3 items-start">
          <span class="font-display text-[10px] text-flare tabular-nums mt-1">
            0{{ i + 1 }}
          </span>
          <span class="text-sm text-ink-muted text-pretty">{{ step }}</span>
        </li>
      </ol>

      <div class="bg-embers ring-1 ring-white/5 rounded-3xl p-6 flex flex-col items-center">
        <QRCodeView v-if="pairUrl" :value="pairUrl" :size="224" />
        <div v-else class="size-56 bg-ink rounded-2xl p-3 flex items-center justify-center">
          <div class="size-full rounded-xl animate-pulse bg-ink/20" />
        </div>

        <p v-if="code" class="font-display tracking-[0.35em] text-lg mt-4 uppercase">
          {{ code }}
        </p>

        <p class="text-[11px] text-ink-dim text-center mt-3 leading-relaxed text-pretty">
          {{
            state === "expired"
              ? "This code expired. Generate a new one."
              : "Valid for 10 minutes, usable once. Anyone with this code can read these chats — only show it to your own device."
          }}
        </p>

        <div class="mt-4 flex items-center gap-2 text-[10px] uppercase tracking-widest text-ink-muted">
          <template v-if="state === 'waiting'">
            <Smartphone class="size-3.5 text-flare animate-pulse" />
            Waiting for the other device…
          </template>
        </div>

        <button
          type="button"
          class="mt-4 w-full bg-night/40 ring-1 ring-white/10 py-2.5 rounded-xl text-xs text-ink-muted flex items-center justify-center gap-2"
          @click="nonce++"
        >
          <RefreshCw class="size-3.5" /> New code
        </button>
      </div>
    </template>

    <p v-if="error" class="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
      {{ error }}
    </p>
  </section>
</template>
