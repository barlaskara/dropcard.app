<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { hexToBytes } from "@dropnote/vision-core";
import type { ChatGetOutput, ChatRetentionConfig } from "@dropnote/contracts";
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

const state = ref<ChatGetOutput | null>(null);
const draft = ref("");
const mounted = ref(false);
const outbox = ref<OutboxMessage[]>([]);
const loadingOlder = ref(false);

const messageCount = computed(
  () => (state.value?.messages.length ?? 0) + outbox.value.length,
);
const latestMessageKey = computed<string | null>(() => {
  const lastOutbox = outbox.value[outbox.value.length - 1];
  if (lastOutbox) return `outbox:${lastOutbox.clientId}`;
  const msgs = state.value?.messages;
  const lastMsg = msgs?.[msgs.length - 1];
  if (lastMsg) return `msg:${lastMsg.id}`;
  return null;
});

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
  messageCount,
  latestMessageKey,
  isPrepending: loadingOlder,
});

function registerContainer(el: HTMLDivElement | null) {
  messagesContainerRef.value = el;
}

function registerInput(el: HTMLTextAreaElement | null) {
  inputRef.value = el;
}

let cancelEditIfDeleted: (messageId: string) => void = () => {};

const {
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
  state,
  isOnline,
  deviceReady,
  mounted,
  outbox,
  draft,
  loadingOlder,
  messagesContainerRef,
  handleMessagesScroll,
  notifyIncomingWhileScrolledUp,
  onRemoteMessageDeleted: (messageId) => cancelEditIfDeleted(messageId),
});

const secretNoteMessageId = computed<string | null>(() => {
  if (hasMoreMessages.value) return null;
  const first = state.value?.messages[0];
  if (!first || first.sender_slot !== "a" || first.deleted_at) return null;
  const opener = state.value?.chat.opener_message?.trim();
  if (opener) return first.body.trim() === opener ? first.id : null;
  return state.value?.chat.kind === "note" ? first.id : null;
});

const {
  dismissedSync,
  optionsOpen,
  togglingArchive,
  pendingCardExpanded,
  selectedMessageId,
  safetyOpen,
  leaveOpen,
  leavingChat,
  slipModalOpen,
  isEditingNote,
  editNoteDraft,
  savingNote,
  isRenamingChat,
  renameChatDraft,
  savingRename,
  editingMessage,
  savingMessageEdit,
  confirmDeleteMessage,
  deletingMessage,
  draftLinkError,
  isSecretNoteMessage,
  openRenameChatModal,
  handleSaveRenameChat,
  dismissSyncBanner,
  openEditNoteModal,
  handleSaveEditedNote,
  handleComposerKeydown,
  handleComposerSubmit,
  canMutateMessage,
  toggleMessageActions,
  handleCopyMessage,
  handleToggleArchiveChat,
  startEditMessage,
  cancelEditMessage,
  handleConfirmDeleteMessage,
  retryOutboxItem,
  discardOutboxItem,
  handleKeepToggle,
  handleLeaveChat,
  handleBindAnon,
} = useChatRoomActions({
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

cancelEditIfDeleted = (messageId) => {
  if (editingMessage.value?.id === messageId) {
    cancelEditMessage();
  }
};

function onGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (optionsOpen.value || safetyOpen.value || leaveOpen.value || slipModalOpen.value) {
    return;
  }
  if (isEditingNote.value || isRenamingChat.value || confirmDeleteMessage.value) {
    return;
  }
  if (selectedMessageId.value) {
    selectedMessageId.value = null;
  }
}

onMounted(() => {
  mounted.value = true;
  if (!draft.value && !editingMessage.value && CHAT_UUID_RE.test(chatId.value)) {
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
    (state.value?.messages.length === 0 || pendingCardExpanded.value),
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
      @open-slip="slipModalOpen = true"
      @toggle-keep="handleKeepToggle"
      @open-options="optionsOpen = true"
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
      :toggling-archive="togglingArchive"
      :active-pool="activePool"
      :has-more-messages="hasMoreMessages"
      :loading-older="loadingOlder"
      :hydrating-from-idb="hydratingFromIdb"
      :loading-chat="loadingChat"
      :server-loaded-for-chat="serverLoadedForChat"
      :message-timeline="messageTimeline"
      :outbox="outbox"
      :editing-message-id="editingMessage?.id ?? null"
      :selected-message-id="selectedMessageId"
      :dismissed-sync="dismissedSync"
      :floating-day-visible="floatingDayVisible"
      :active-floating-day-label="activeFloatingDayLabel"
      :show-jump-to-bottom="showJumpToBottom"
      :unseen-below-count="unseenBelowCount"
      :is-secret-note-message="isSecretNoteMessage"
      :can-mutate-message="canMutateMessage"
      :register-container="registerContainer"
      @scroll="handleMessagesScroll"
      @clear-selected="selectedMessageId = null"
      @retry-offline="handleRetryOfflineChat"
      @toggle-archive="handleToggleArchiveChat"
      @toggle-pending-card="pendingCardExpanded = !pendingCardExpanded"
      @open-slip="slipModalOpen = true"
      @open-edit-note="openEditNoteModal"
      @load-older="loadOlderMessages"
      @toggle-message-actions="toggleMessageActions"
      @copy-message="handleCopyMessage"
      @edit-message="startEditMessage"
      @delete-message="(msg) => { selectedMessageId = null; confirmDeleteMessage = msg; }"
      @retry-outbox="retryOutboxItem"
      @discard-outbox="discardOutboxItem"
      @bind-anon="handleBindAnon"
      @sign-in="navigateTo({ path: '/auth', query: { next: `/chat/${chatId}` } })"
      @dismiss-sync="dismissSyncBanner"
      @jump-to-bottom="jumpToBottom"
    />

    <ChatRoomComposer
      :chat-state="state"
      :is-online="isOnline"
      :is-keyboard-open="isKeyboardOpen"
      :leaving-chat="leavingChat"
      :step-up-required="stepUpRequired"
      :anon-replies-limit="anonRepliesLimit"
      :anon-replies-remaining="anonRepliesRemaining"
      :auth-next-path="authNextPath"
      :draft="draft"
      :draft-link-error="draftLinkError"
      :editing-message="editingMessage"
      :saving-message-edit="savingMessageEdit"
      :register-input="registerInput"
      @update:draft="draft = $event"
      @submit="handleComposerSubmit"
      @leave-chat="handleLeaveChat"
      @persist-draft="setDraft(chatId, draft)"
      @cancel-edit="cancelEditMessage"
      @focus="handleInputFocus"
      @blur="handleInputBlur"
      @keydown="handleComposerKeydown"
    />

    <ChatRoomModals
      v-model:options-open="optionsOpen"
      v-model:safety-open="safetyOpen"
      v-model:slip-modal-open="slipModalOpen"
      v-model:is-editing-note="isEditingNote"
      v-model:edit-note-draft="editNoteDraft"
      v-model:leave-open="leaveOpen"
      v-model:is-renaming-chat="isRenamingChat"
      v-model:rename-chat-draft="renameChatDraft"
      :chat-id="chatId"
      :chat-state="state"
      :peer-label="peerLabel"
      :default-peer-label="defaultPeerLabel"
      :waiting-for-join="waitingForJoin"
      :toggling-archive="togglingArchive"
      :saving-note="savingNote"
      :leaving-chat="leavingChat"
      :saving-rename="savingRename"
      :confirm-delete-open="Boolean(confirmDeleteMessage)"
      :deleting-message="deletingMessage"
      @open-rename="
        optionsOpen = false;
        openRenameChatModal();
      "
      @open-slip="
        optionsOpen = false;
        slipModalOpen = true;
      "
      @open-edit-note="
        optionsOpen = false;
        openEditNoteModal();
      "
      @toggle-archive="handleToggleArchiveChat"
      @open-safety="
        optionsOpen = false;
        safetyOpen = true;
      "
      @open-leave="
        optionsOpen = false;
        leaveOpen = true;
      "
      @blocked="
        removeCachedChat(chatId);
        clearDraft(chatId);
        navigateTo('/chats');
      "
      @save-note="handleSaveEditedNote"
      @leave="handleLeaveChat"
      @save-rename="handleSaveRenameChat"
      @close-confirm-delete="confirmDeleteMessage = null"
      @confirm-delete="handleConfirmDeleteMessage"
    />
  </div>
</template>
