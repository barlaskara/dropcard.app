<script setup lang="ts">
import { ref, watch } from "vue";
import { Loader2, Send, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { apiPost } from "~/utils/api";
import { getAnonToken } from "~/utils/anon";
import { DM_ALLOWANCE, useMatchbox } from "~/composables/useMatchbox";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import type { Peer, RadarBalance } from "~~/shared/matchbox/types";

const props = defineProps<{
  open: boolean;
  peer: Peer | null;
  spaceName?: string;
}>();

const emit = defineEmits<{
  close: [];
  sent: [
    payload: {
      peerId: string;
      status: "pending" | "connected";
      chatId: string | null;
      balance?: RadarBalance;
    },
  ];
}>();

const { dmBalance, setRemoteBalance } = useMatchbox();
const isOnline = useOnlineStatus();

const note = ref("");
const sending = ref(false);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      note.value = "";
      sending.value = false;
    }
  },
);

async function handleSubmit() {
  if (!props.peer || sending.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to send a Direct Message.");
    return;
  }
  const clean = note.value.trim();
  if (clean.length < 2) {
    toast.error("Write a short opening note first.");
    return;
  }
  if (dmBalance.value <= 0) {
    toast.error("No Direct Messages left", {
      description: "Unanswered Direct Messages refund automatically after 24 hours.",
    });
    return;
  }
  sending.value = true;
  try {
    const res = await apiPost<{
      status: "pending" | "connected";
      chatId: string | null;
      requestId: string | null;
      balance?: RadarBalance;
    }>("/api/spaces/dm", {
      toDeviceId: props.peer.id,
      note: clean,
      spaceName: props.spaceName,
      anonToken: getAnonToken() || undefined,
    });
    if (res.balance) {
      setRemoteBalance(res.balance);
    }
    emit("sent", {
      peerId: props.peer.id,
      status: res.status,
      chatId: res.chatId,
      balance: res.balance,
    });
    emit("close");
    if (res.status === "connected" && res.chatId) {
      toast.success("Chat opened!", {
        description: "You're connected — jumping into your conversation.",
      });
      await navigateTo(`/chat/${res.chatId}`);
    } else {
      toast.success("Direct Message request sent", {
        description: "Delivered to their Chats as a pending request.",
      });
    }
  } catch (err) {
    toast.error(sanitizeErrorMessage(err, "Could not send Direct Message right now."));
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <BaseModal
    :open="open && Boolean(peer)"
    label="Direct Message Request"
    variant="sheet"
    panel-class="max-h-[88dvh] overflow-y-auto p-5 space-y-4"
    @close="emit('close')"
  >
    <div class="mx-auto h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />

    <div class="flex items-start justify-between gap-3">
      <div v-if="peer" class="flex min-w-0 items-center gap-3">
        <CartoonAvatar
          :seed="peer.avatarSeed"
          :size="48"
          :fuzz="peer.anonymity"
          :config="peer.avatarConfig ?? undefined"
          :image-url="peer.avatarMode === 'photo' ? (peer.photoUrl ?? undefined) : undefined"
        />
        <div class="min-w-0">
          <h2 class="truncate font-display text-base font-bold text-foreground">
            Message {{ peer.displayHint }}<span v-if="peer.age" class="tabular-nums">, {{ peer.age }}</span>
          </h2>
          <p class="text-xs text-muted-foreground tabular-nums">
            {{ dmBalance }}/{{ DM_ALLOWANCE }} Direct Messages left · refunds in 24h
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label="Close"
        class="theme-motion grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        @click="emit('close')"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <p class="text-xs leading-relaxed text-muted-foreground">
      Your opening note arrives in their <strong class="text-foreground">Chats</strong> as a
      pending request. If they accept, your note starts the conversation immediately.
    </p>

    <div class="space-y-1.5">
      <label for="radar-dm-note" class="block text-xs font-semibold text-foreground">
        Opening note
      </label>
      <textarea
        id="radar-dm-note"
        v-model="note"
        maxlength="240"
        rows="3"
        placeholder="Say something genuine — what caught your eye?"
        class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
      />
      <div class="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Costs 1 Direct Message</span>
        <span>{{ note.length }}/240</span>
      </div>
    </div>

    <div class="flex items-center gap-2 pt-1">
      <button
        type="button"
        class="theme-motion min-h-12 rounded-xl border border-border bg-surface-2 px-4 text-sm font-medium text-muted-foreground hover:text-foreground"
        @click="emit('close')"
      >
        Cancel
      </button>
      <button
        type="button"
        :disabled="sending || note.trim().length < 2 || dmBalance <= 0"
        class="theme-motion inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-45"
        @click="handleSubmit"
      >
        <Loader2 v-if="sending" class="size-4 animate-spin" aria-hidden="true" />
        <Send v-else class="size-4" aria-hidden="true" />
        <span>{{ sending ? "Sending…" : dmBalance <= 0 ? "No DM left" : "Send Request" }}</span>
      </button>
    </div>
  </BaseModal>
</template>
