<script setup lang="ts">
import { ref, watch } from "vue";
import { Copy, Share2, Check } from "lucide-vue-next";
import { apiPost } from "~/utils/api";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";

withDefaults(
  defineProps<{
    embedded?: boolean;
  }>(),
  {
    embedded: false,
  },
);

const anonToken = useAnonToken();
const { authed, session } = useAuthed();
const { ready, deviceId } = useDeviceIdentity();
const { copied, copyText } = useCopyFeedback(1500);
const isOnline = useOnlineStatus();

const shortId = ref<string | null>(null);
const url = ref("");
const failed = ref(false);
const failedOffline = ref(false);
const lastIdentityKey = ref<string | null>(null);

watch(
  [ready, deviceId, anonToken, authed, () => session.value?.user?.id ?? null, isOnline],
  ([isReady, dId, token, isAuthed, uId, online], _prev, onCleanup) => {
    const identityKey = `${dId ?? ""}:${isAuthed && uId ? uId : "anon"}`;
    if (lastIdentityKey.value !== identityKey) {
      lastIdentityKey.value = identityKey;
      shortId.value = null;
      url.value = "";
      failed.value = false;
      failedOffline.value = false;
    }

    if (!isReady) return;
    if (shortId.value && url.value) return;
    if (!dId) {
      failed.value = true;
      failedOffline.value = false;
      return;
    }
    if (!online) {
      failed.value = true;
      failedOffline.value = true;
      return;
    }
    let alive = true;
    onCleanup(() => {
      alive = false;
    });
    failed.value = false;
    failedOffline.value = false;
    apiPost<{ shortId: string }>("/api/contacts/my-code", {
      anonToken: token || undefined,
    })
      .then((res) => {
        if (!alive) return;
        shortId.value = res.shortId;
        url.value = `${window.location.origin}/n/${res.shortId}`;
      })
      .catch(() => {
        if (alive) {
          failed.value = true;
          failedOffline.value = !isOnline.value;
        }
      });
  },
  { immediate: true },
);

async function share() {
  if (!navigator.share) {
    void copyText(url.value, "Link copied");
    return;
  }
  try {
    await navigator.share({
      title: "Add me on Dropnote",
      text: "Scan to connect",
      url: url.value,
    });
  } catch {
    /* dismissed */
  }
}
</script>

<template>
  <div
    :class="
      embedded
        ? 'flex flex-col items-center'
        : 'surface-card rounded-3xl p-6 flex flex-col items-center'
    "
  >
    <template v-if="!embedded">
      <p class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-1">
        Your code
      </p>
      <h3 class="font-display text-lg font-bold text-foreground mb-4">Scan to add me</h3>
    </template>

    <QRCodeView v-if="url" :value="url" :size="208" />
    <div
      v-else-if="failed"
      class="size-52 rounded-2xl border border-border bg-surface-2 p-4 flex items-center justify-center"
    >
      <p class="text-xs text-muted-foreground text-center leading-relaxed">
        {{
          failedOffline || !isOnline
            ? "You are currently offline. Connect to load your personal QR code."
            : "Could not generate your contact code right now. Please try again shortly."
        }}
      </p>
    </div>
    <div
      v-else
      class="size-52 rounded-2xl border border-border bg-surface-2 p-3 flex items-center justify-center"
    >
      <div class="size-full rounded-xl animate-pulse bg-border/40" />
    </div>

    <p
      v-if="shortId"
      class="font-mono tracking-[0.28em] text-sm mt-3 text-muted-foreground uppercase"
    >
      {{ shortId }}
    </p>

    <p class="text-xs text-muted-foreground text-center mt-2 text-pretty leading-relaxed">
      Permanent — no countdown. Anyone who scans this can send a request; once you accept, the
      chat stays open.
    </p>

    <div class="flex gap-2 mt-4 w-full">
      <button
        type="button"
        :disabled="!url"
        class="theme-motion flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-xs font-display flex items-center justify-center gap-2 disabled:opacity-50"
        @click="share"
      >
        <Share2 class="size-3.5" aria-hidden="true" /> Share
      </button>
      <button
        type="button"
        :disabled="!url"
        class="theme-motion flex-1 min-h-11 rounded-xl border border-border bg-surface-2 text-xs font-medium text-foreground flex items-center justify-center gap-2 hover:bg-surface-2/80 disabled:opacity-50"
        @click="copyText(url, 'Link copied')"
      >
        <Check v-if="copied" class="size-3.5 text-emerald-500" aria-hidden="true" />
        <Copy v-else class="size-3.5" aria-hidden="true" />
        {{ copied ? "Copied" : "Copy link" }}
      </button>
    </div>
  </div>
</template>
