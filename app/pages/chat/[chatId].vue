<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { hexToBytes } from "@dropnote/vision-core";
import type { ChatRetentionConfig } from "@dropnote/contracts";
import AppShell from "~/components/matchbox/AppShell.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import ChatRoomComposer from "~/components/chat/ChatRoomComposer.vue";
import ChatRoomHeader from "~/components/chat/ChatRoomHeader.vue";
import ChatRoomMessageList from "~/components/chat/ChatRoomMessageList.vue";
import ChatRoomModals from "~/components/chat/ChatRoomModals.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { useChatDrafts } from "~/features/chats/chatDrafts";
import { resolveChatRetention } from "~/features/chats/chatInboxHelpers";
import {
  CHAT_UUID_RE,
  computeDefaultPeerLabel,
  computeHeaderSubtitle,
  computeStatusDotClass,
  type OutboxMessage,
} from "~/features/chats/chatRoomHelpers";
import { buildMessageTimeline } from "~/features/chats/chatTimeline";
import { useChatRoomActions } from "~/features/chats/useChatRoomActions";
import { useChatRoomData } from "~/features/chats/useChatRoomData";
import { useChatScroll } from "~/features/chats/useChatScroll";
import { removeCachedChat } from "~/utils/chat-cache";

useSeoMeta({
  title: "Chat — DropNote",
  robots: "noindex",
});

const runtimeConfig = useRuntimeConfig();
const retention = computed<ChatRetentionConfig>(() =>
  resolveChatRetention(
    runtimeConfig.public?.chatRetention as Partial<ChatRetentionConfig> | undefined,
  ),
);

const route = useRoute();
const chatId = computed(() => String(route.params.chatId || ""));

const { state: matchboxState } = useMatchbox();
const { authed } = useAuthed();
const isOnline = useOnlineStatus();
const { ready: deviceReady } = useDeviceIdentity();
const { getDraft, setDraft, clearDraft } = useChatDrafts();

const draft = ref("");
const mounted = ref(false);
const outbox = ref<OutboxMessage[]>([]);
const loadingOlder = ref(false);

// Late-bound callbacks so useChatRoomData and useChatRoomActions stay decoupled
let resetActionsForChat: (id: string) => void = () => {};
let cancelEditIfDeleted: (messageId: string) => void = () => {};
let scrollMessageCount = computed(() => outbox.value.length);
let latestMessageKey = computed<string | null>(() => {
  const lastOutbox = outbox.value[outbox.value.length - 1];
  return lastOutbox ? `outbox:${lastOutbox.clientId}` : null;
});

const messageCountRef = computed(() => scrollMessageCount.value);
const latestKeyRef = computed(() => latestMessageKey.value);

const {
  isKeyboardOpen,
  messagesContainerRef,
  inputRef,
  showJumpToBottom,
  unseenBelowCount,
  activeFloatingDayLabel,
  floatingDayVisible,
  chatContainerStyle,
  jumpToBottom,
  notifyIncomingWhileScrolledUp,
  handleMessagesScroll,
  handleInputFocus,
  handleInputBlur,
} = useChatScroll({
  chatId,
  messageCount: messageCountRef,
  latestMessageKey: latestKeyRef,
  isPrepending: loadingOlder,
});

const {
  state,
  errorKind,
  error,
  loadingChat,
  hydratingFromIdb,
  serverLoadedForChat,
  hasMoreMessages,
  stepUpRequired,
  realtimeActive,
  seedCursor,
  isAlive,
  loadChat,
  loadOlderMessages,
  handleRetryOfflineChat,
} = useChatRoomData({
  chatId,
  isOnline,
  deviceReady,
  mounted,
  outbox,
  draft,
  loadingOlder,
  messagesContainerRef,
  handleMessagesScroll,
  notifyIncomingWhileScrolledUp,
  onChatSwitched: (id) => resetActionsForChat(id),
  onRemoteMessageDeleted: (messageId) => cancelEditIfDeleted(messageId),
});

scrollMessageCount = computed(
  () => (state.value?.messages.length ?? 0) + outbox.value.length,
);
latestMessageKey = computed<string | null>(() => {
  const lastOutbox = outbox.value[outbox.value.length - 1];
  if (lastOutbox) return `outbox:${lastOutbox.clientId}`;
  const msgs = state.value?.messages;
  const lastMsg = msgs?.[msgs.length - 1];
  if (lastMsg) return `msg:${lastMsg.id}`;
  return null;
});

const secretNoteMessageId = computed<string | null>(() => {
  if (hasMoreMessages.value) return null;
  const first = state.value?.messages[0];
  if (!first || first.sender_slot !== "a" || first.deleted_at) return null;
  const opener = state.value?.chat.opener_message?.trim();
  if (opener) return first.body.trim() === opener ? first.id : null;
  return state.value?.chat.kind === "note" ? first.id : null;
});

const actions = useChatRoomActions({
  chatId,
  state,
  isOnline,
  mounted,
  draft,
  outbox,
  stepUpRequired,
  inputRef,
  secretNoteMessageId,
  isAlive,
  loadChat,
  seedCursor,
});

resetActionsForChat = (id) => actions.resetForChatSwitch(id);
cancelEditIfDeleted = (messageId) => {
  if (actions.editingMessage.value?.id === messageId) {
    actions.cancelEditMessage();
  }
};

function onGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (
    actions.optionsOpen.value ||
    actions.safetyOpen.value ||
    actions.leaveOpen.value ||
    actions.slipModalOpen.value
  ) {
    return;
  }
  if (
    actions.isEditingNote.value ||
    actions.isRenamingChat.value ||
    actions.confirmDeleteMessage.value
  ) {
    return;
  }
  if (actions.selectedMessageId.value) {
    actions.selectedMessageId.value = null;
  }
}

onMounted(() => {
  mounted.value = true;
  if (!draft.value && !actions.editingMessage.value && CHAT_UUID_RE.test(chatId.value)) {
    const saved = getDraft(chatId.value);
    if (saved) draft.value = saved;
  }
  window.addEventListener("keydown", onGlobalKeydown);
});

onUnmounted(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onGlobalKeydown);
  }
});

const doodleBitmap = computed(() => {
  const hex = state.value?.chat.doodle_hex;
  if (!hex) return null;
  try {
    return hexToBytes(hex);
  } catch {
    return null;
  }
});

const anonRepliesLimit = computed(() => state.value?.chat.anon_replies_limit ?? null);
const anonRepliesRemaining = computed(() => {
  const lim = anonRepliesLimit.value;
  if (lim === null) return null;
  const used = state.value?.chat.anon_replies_used ?? 0;
  return Math.max(0, lim - used);
});
const authNextPath = computed(() => `/chat/${chatId.value}`);

const waitingForJoin = computed(() => state.value?.chat.waiting_for_join ?? false);
const defaultPeerLabel = computed(() => computeDefaultPeerLabel(state.value?.chat, chatId.value));
const peerLabel = computed(() => {
  const custom = state.value?.chat.custom_title?.trim();
  return custom || defaultPeerLabel.value;
});
const statusDotClass = computed(() =>
  computeStatusDotClass(state.value?.chat, {
    isOnline: isOnline.value,
    waitingForJoin: waitingForJoin.value,
    realtimeActive: realtimeActive.value,
  }),
);
const headerSubtitle = computed(() =>
  computeHeaderSubtitle(state.value?.chat, {
    waitingForJoin: waitingForJoin.value,
    realtimeActive: realtimeActive.value,
  }),
);

const showExpandedPendingCard = computed(
  () =>
    waitingForJoin.value &&
    (state.value?.messages.length === 0 || actions.pendingCardExpanded.value),
);

const showHeaderPeerAvatar = computed(() =>
  Boolean(
    state.value &&
      !waitingForJoin.value &&
      !state.value.chat.peer_deleted &&
      (state.value.chat.kind === "contact" || !doodleBitmap.value),
  ),
);
const headerPeerAvatarSeed = computed(
  () => state.value?.chat.peer_avatar?.seed || chatId.value,
);
const headerPeerAvatarPhotoUrl = computed(() =>
  state.value?.chat.peer_avatar?.mode === "photo" && state.value.chat.peer_avatar.photo_url
    ? state.value.chat.peer_avatar.photo_url
    : undefined,
);
const headerPeerAvatarFuzz = computed(() => state.value?.chat.peer_avatar?.anonymity ?? 0);

const activePool = computed(() =>
  matchboxState.value.pools.find(
    (p) => p.id === matchboxState.value.presence.pool && p.offer?.active,
  ),
);

const messageTimeline = computed(() =>
  buildMessageTimeline(state.value?.messages ?? [], {
    secretNoteId: secretNoteMessageId.value,
  }),
);
</script>

<template>
  <AppShell v-if="error" title="Chat" :back="{ to: '/chats', label: 'Chats' }" :hide-default-right="true">
    <OfflineFallbackCard
      v-if="errorKind === 'offline'"
      title="You are currently offline"
      description="This conversation hasn't been saved to your device yet. Connect to load messages or browse saved chats below."
      :retrying="loadingChat"
      @retry="handleRetryOfflineChat"
    />

    <div v-else class="surface-card space-y-3 p-8 text-center">
      <p class="text-xs font-semibold uppercase tracking-widest text-primary">
        {{ errorKind === "expired" ? "Note expired" : "Couldn't load chat" }}
      </p>
      <h2 class="font-display text-xl font-bold">{{ error }}</h2>
      <div class="flex flex-wrap justify-center gap-3 pt-1">
        <button
          v-if="errorKind === 'error'"
          type="button"
          class="theme-motion inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
          @click="loadChat"
        >
          Try again
        </button>
        <NuxtLink
          to="/chats"
          class="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to chats →
        </NuxtLink>
      </div>
    </div>
  </AppShell>

  <div
    v-else-if="!state"
    class="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground"
    :style="chatContainerStyle"
    aria-busy="true"
    aria-label="Loading chat"
  >
    <header class="shrink-0 border-b border-border bg-background/90">
      <div class="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3.5 pb-3">
        <BackButton to="/chats" label="Chats" />
        <div class="size-9 shrink-0 animate-pulse rounded-xl bg-secondary" />
        <div class="min-w-0 flex-1 space-y-1.5">
          <div class="h-4 w-32 animate-pulse rounded-md bg-secondary" />
          <div class="h-3 w-20 animate-pulse rounded-md bg-secondary/70" />
        </div>
        <div class="size-9 shrink-0 animate-pulse rounded-xl bg-secondary" />
      </div>
    </header>
    <div class="min-h-0 flex-1 overflow-hidden">
      <div class="mx-auto w-full max-w-2xl space-y-3 px-4 py-6">
        <div class="mx-auto h-6 w-20 animate-pulse rounded-full bg-secondary/80" />
        <div class="h-12 w-3/5 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
        <div class="ml-auto h-10 w-1/2 animate-pulse rounded-2xl rounded-br-md bg-primary/20" />
        <div class="h-16 w-2/3 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
        <div class="ml-auto h-11 w-2/5 animate-pulse rounded-2xl rounded-br-md bg-primary/20" />
        <div class="h-10 w-1/2 animate-pulse rounded-2xl rounded-bl-md bg-card border border-border/60" />
      </div>
    </div>
    <div class="shrink-0 border-t border-border/60 bg-background/95 px-4 pt-2 pb-[calc(max(1.25rem,env(safe-area-inset-bottom))+1.25rem)] md:pb-6">
      <div class="mx-auto h-14 max-w-2xl animate-pulse rounded-2xl border border-border bg-card/80" />
    </div>
  </div>

  <div
    v-else
    class="fixed inset-x-0 flex flex-col overflow-hidden bg-background text-foreground print:static print:h-auto print:overflow-visible"
    :style="chatContainerStyle"
  >
    <ChatRoomHeader
      :chat-state="state"
      :doodle-bitmap="doodleBitmap"
      :waiting-for-join="waitingForJoin"
      :show-header-peer-avatar="showHeaderPeerAvatar"
      :header-peer-avatar-seed="headerPeerAvatarSeed"
      :header-peer-avatar-photo-url="headerPeerAvatarPhotoUrl"
      :header-peer-avatar-fuzz="headerPeerAvatarFuzz"
      :peer-label="peerLabel"
      :header-subtitle="headerSubtitle"
      :status-dot-class="statusDotClass"
      @open-slip="actions.slipModalOpen.value = true"
      @toggle-keep="actions.handleKeepToggle"
      @open-options="actions.optionsOpen.value = true"
    />

    <ChatRoomMessageList
      :chat-id="chatId"
      :chat-state="state"
      :is-online="isOnline"
      :authed="authed"
      :waiting-for-join="waitingForJoin"
      :doodle-bitmap="doodleBitmap"
      :pending-note-delete-days="retention.pendingNoteDeleteDays"
      :show-expanded-pending-card="showExpandedPendingCard"
      :toggling-archive="actions.togglingArchive.value"
      :active-pool="activePool"
      :has-more-messages="hasMoreMessages"
      :loading-older="loadingOlder"
      :hydrating-from-idb="hydratingFromIdb"
      :loading-chat="loadingChat"
      :server-loaded-for-chat="serverLoadedForChat"
      :message-timeline="messageTimeline"
      :outbox="outbox"
      :editing-message-id="actions.editingMessage.value?.id ?? null"
      :selected-message-id="actions.selectedMessageId.value"
      :dismissed-sync="actions.dismissedSync.value"
      :floating-day-visible="floatingDayVisible"
      :active-floating-day-label="activeFloatingDayLabel"
      :show-jump-to-bottom="showJumpToBottom"
      :unseen-below-count="unseenBelowCount"
      :is-secret-note-message="actions.isSecretNoteMessage"
      :can-mutate-message="actions.canMutateMessage"
      :register-container="(el) => { messagesContainerRef = el; }"
      @scroll="handleMessagesScroll"
      @clear-selected="actions.selectedMessageId.value = null"
      @retry-offline="handleRetryOfflineChat"
      @toggle-archive="actions.handleToggleArchiveChat"
      @toggle-pending-card="actions.pendingCardExpanded.value = !actions.pendingCardExpanded.value"
      @open-slip="actions.slipModalOpen.value = true"
      @open-edit-note="actions.openEditNoteModal"
      @load-older="loadOlderMessages"
      @toggle-message-actions="actions.toggleMessageActions"
      @copy-message="actions.handleCopyMessage"
      @edit-message="actions.startEditMessage"
      @delete-message="(msg) => { actions.selectedMessageId.value = null; actions.confirmDeleteMessage.value = msg; }"
      @retry-outbox="actions.retryOutboxItem"
      @discard-outbox="actions.discardOutboxItem"
      @bind-anon="actions.handleBindAnon"
      @sign-in="navigateTo({ path: '/auth', query: { next: `/chat/${chatId}` } })"
      @dismiss-sync="actions.dismissSyncBanner"
      @jump-to-bottom="jumpToBottom"
    />

    <ChatRoomComposer
      :chat-id="chatId"
      :chat-state="state"
      :is-online="isOnline"
      :is-keyboard-open="isKeyboardOpen"
      :leaving-chat="actions.leavingChat.value"
      :step-up-required="stepUpRequired"
      :anon-replies-limit="anonRepliesLimit"
      :anon-replies-remaining="anonRepliesRemaining"
      :auth-next-path="authNextPath"
      :draft="draft"
      :draft-link-error="actions.draftLinkError.value"
      :editing-message="actions.editingMessage.value"
      :saving-message-edit="actions.savingMessageEdit.value"
      :register-input="(el) => { inputRef = el; }"
      @update:draft="draft = $event"
      @submit="actions.handleComposerSubmit"
      @leave-chat="actions.handleLeaveChat"
      @persist-draft="setDraft(chatId, draft)"
      @cancel-edit="actions.cancelEditMessage"
      @focus="handleInputFocus"
      @blur="handleInputBlur"
      @keydown="actions.handleComposerKeydown"
    />

    <ChatRoomModals
      v-model:options-open="actions.optionsOpen.value"
      v-model:safety-open="actions.safetyOpen.value"
      v-model:slip-modal-open="actions.slipModalOpen.value"
      v-model:is-editing-note="actions.isEditingNote.value"
      v-model:edit-note-draft="actions.editNoteDraft.value"
      v-model:leave-open="actions.leaveOpen.value"
      v-model:is-renaming-chat="actions.isRenamingChat.value"
      v-model:rename-chat-draft="actions.renameChatDraft.value"
      :chat-id="chatId"
      :chat-state="state"
      :peer-label="peerLabel"
      :default-peer-label="defaultPeerLabel"
      :waiting-for-join="waitingForJoin"
      :toggling-archive="actions.togglingArchive.value"
      :saving-note="actions.savingNote.value"
      :leaving-chat="actions.leavingChat.value"
      :saving-rename="actions.savingRename.value"
      :confirm-delete-open="Boolean(actions.confirmDeleteMessage.value)"
      :deleting-message="actions.deletingMessage.value"
      @open-rename="
        actions.optionsOpen.value = false;
        actions.openRenameChatModal();
      "
      @open-slip="
        actions.optionsOpen.value = false;
        actions.slipModalOpen.value = true;
      "
      @open-edit-note="
        actions.optionsOpen.value = false;
        actions.openEditNoteModal();
      "
      @toggle-archive="actions.handleToggleArchiveChat"
      @open-safety="
        actions.optionsOpen.value = false;
        actions.safetyOpen.value = true;
      "
      @open-leave="
        actions.optionsOpen.value = false;
        actions.leaveOpen.value = true;
      "
      @blocked="
        removeCachedChat(chatId);
        clearDraft(chatId);
        navigateTo('/chats');
      "
      @save-note="actions.handleSaveEditedNote"
      @leave="actions.handleLeaveChat"
      @save-rename="actions.handleSaveRenameChat"
      @close-confirm-delete="actions.confirmDeleteMessage.value = null"
      @confirm-delete="actions.handleConfirmDeleteMessage"
    />
  </div>
</template>
