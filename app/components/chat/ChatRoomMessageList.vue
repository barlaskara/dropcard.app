<script setup lang="ts">
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Pencil,
  PenTool,
  QrCode,
  WifiOff,
} from "lucide-vue-next";
import type { ChatGetOutput } from "@dropnote/contracts";
import ChatMessageBubble from "~/components/chat/ChatMessageBubble.vue";
import ChatOutboxBubble from "~/components/chat/ChatOutboxBubble.vue";
import DrawCodeSlipFrame from "~/components/drawcode/DrawCodeSlipFrame.vue";
import MatchOfferBanner from "~/components/matchbox/MatchOfferBanner.vue";
import type { OutboxMessage } from "~/features/chats/chatRoomHelpers";
import type { MessageTimelineItem } from "~/features/chats/chatTimeline";
import type { CachedChatMessage } from "~/utils/chat-cache";
import type { MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

defineProps<{
  chatId: string;
  chatState: ChatGetOutput;
  isOnline: boolean;
  authed: boolean;
  waitingForJoin: boolean;
  doodleBitmap: Uint8Array | null;
  pendingNoteDeleteDays: number;
  showExpandedPendingCard: boolean;
  togglingArchive: boolean;
  activePool?: MatchPool;
  hasMoreMessages: boolean;
  loadingOlder: boolean;
  hydratingFromIdb: boolean;
  loadingChat: boolean;
  serverLoadedForChat: boolean;
  messageTimeline: MessageTimelineItem<CachedChatMessage>[];
  outbox: OutboxMessage[];
  editingMessageId: string | null;
  selectedMessageId: string | null;
  dismissedSync: boolean;
  floatingDayVisible: boolean;
  activeFloatingDayLabel: string | null;
  showJumpToBottom: boolean;
  unseenBelowCount: number;
  isSecretNoteMessage: (m: CachedChatMessage) => boolean;
  canMutateMessage: (m: CachedChatMessage) => boolean;
  registerContainer: (el: HTMLDivElement | null) => void;
}>();

const emit = defineEmits<{
  scroll: [];
  clearSelected: [];
  retryOffline: [];
  toggleArchive: [];
  togglePendingCard: [];
  openSlip: [];
  openEditNote: [];
  loadOlder: [];
  toggleMessageActions: [message: CachedChatMessage];
  copyMessage: [message: CachedChatMessage];
  editMessage: [message: CachedChatMessage];
  deleteMessage: [message: CachedChatMessage];
  retryOutbox: [clientId: string];
  discardOutbox: [clientId: string];
  bindAnon: [];
  signIn: [];
  dismissSync: [];
  jumpToBottom: [];
}>();
</script>

<template>
  <div class="relative min-h-0 flex-1 overflow-hidden">
    <!-- Floating WhatsApp-style chronological day pill while scrolling -->
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="-translate-y-1 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <div
        v-if="floatingDayVisible && activeFloatingDayLabel"
        class="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center px-4 print:hidden"
        aria-hidden="true"
      >
        <span class="rounded-full border border-border/80 bg-background/95 px-3 py-1 text-[11px] font-semibold text-muted-foreground shadow-soft backdrop-blur-md">
          {{ activeFloatingDayLabel }}
        </span>
      </div>
    </Transition>

    <div
      :ref="(el) => registerContainer(el as HTMLDivElement | null)"
      class="h-full overflow-y-auto overscroll-contain print:overflow-visible"
      @scroll.passive="emit('scroll')"
      @click="emit('clearSelected')"
    >
      <div class="mx-auto w-full max-w-2xl space-y-4 px-4 py-4">
        <div
          v-if="!isOnline"
          class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground"
        >
          <div class="flex items-center gap-2">
            <WifiOff class="size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <span>Offline — viewing saved messages. Reconnect to send replies.</span>
          </div>
          <button
            type="button"
            class="theme-motion min-h-9 shrink-0 rounded-lg border border-border bg-background px-3 text-[11px] font-semibold text-foreground"
            @click="emit('retryOffline')"
          >
            Retry
          </button>
        </div>

        <div
          v-if="chatState.chat.archived"
          class="surface-card flex items-center justify-between gap-3 border-border bg-secondary/50 px-3.5 py-2.5 text-xs text-foreground"
        >
          <div class="flex min-w-0 items-center gap-2">
            <Archive class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="truncate">
              {{
                chatState.chat.auto_archived
                  ? "This chat was auto-archived due to inactivity."
                  : "This chat is archived."
              }}
            </span>
          </div>
          <button
            type="button"
            :disabled="togglingArchive"
            class="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
            @click="emit('toggleArchive')"
          >
            <ArchiveRestore class="size-3 text-primary" aria-hidden="true" />
            <span>Restore</span>
          </button>
        </div>

        <div v-if="chatState.chat.radius_m" class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            <MapPin class="size-3 text-primary" aria-hidden="true" />
            <span>
              {{ chatState.chat.location_label ? `${chatState.chat.location_label} · ` : "" }}
              {{
                chatState.chat.radius_m >= 1000
                  ? `${chatState.chat.radius_m / 1000} km`
                  : `${chatState.chat.radius_m} m`
              }}
            </span>
          </span>
        </div>

        <div
          v-if="waitingForJoin"
          class="surface-card border-amber-500/30 bg-amber-500/5 text-xs"
        >
          <button
            v-if="chatState.messages.length > 0"
            type="button"
            class="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
            :aria-expanded="showExpandedPendingCard ? 'true' : 'false'"
            @click="emit('togglePendingCard')"
          >
            <span class="flex min-w-0 items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
              <Clock class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">Pending Note · Waiting to join</span>
            </span>
            <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-primary">
              <span>{{ showExpandedPendingCard ? "Hide" : "Details" }}</span>
              <ChevronUp v-if="showExpandedPendingCard" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </span>
          </button>

          <div
            v-if="showExpandedPendingCard"
            :class="cn('space-y-3 p-4', chatState.messages.length > 0 && 'border-t border-amber-500/20 pt-3')"
          >
            <div
              v-if="chatState.messages.length === 0"
              class="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400"
            >
              <Clock class="size-4 shrink-0" aria-hidden="true" />
              <span>Pending Note · Waiting for the other party to join</span>
            </div>
            <p class="leading-relaxed text-muted-foreground">
              {{
                doodleBitmap
                  ? `Hand out your physical DropCode or show it below. Your chat opens as soon as someone scans it (valid for ${pendingNoteDeleteDays} days).`
                  : `Show the QR code or share the link. Your chat opens as soon as someone scans it (valid for ${pendingNoteDeleteDays} days).`
              }}
            </p>
            <div v-if="doodleBitmap" class="py-1">
              <DrawCodeSlipFrame :bitmap="doodleBitmap" class="max-w-[180px]" />
            </div>
            <div v-if="chatState.chat.short_id" class="flex flex-wrap items-center gap-3">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                @click="emit('openSlip')"
              >
                <PenTool v-if="doodleBitmap" class="size-3.5" aria-hidden="true" />
                <QrCode v-else class="size-3.5" aria-hidden="true" />
                <span>
                  {{ doodleBitmap ? "Expand DropCode / QR" : "Show shareable QR & link" }}
                </span>
              </button>
              <button
                v-if="chatState.role === 'a'"
                type="button"
                class="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                @click="emit('openEditNote')"
              >
                <Pencil class="size-3.5" aria-hidden="true" />
                <span>Edit Secret Note</span>
              </button>
            </div>
          </div>
        </div>

        <MatchOfferBanner
          v-if="activePool && !waitingForJoin"
          :pool="activePool"
          :context-id="chatId"
        />

        <div role="log" aria-live="polite" aria-label="Conversation messages">
          <div v-if="hasMoreMessages && isOnline" class="flex justify-center pb-3">
            <button
              type="button"
              :disabled="loadingOlder"
              class="theme-motion inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-secondary px-3.5 text-[11px] font-semibold text-foreground hover:bg-secondary/80 disabled:opacity-50"
              @click="emit('loadOlder')"
            >
              {{ loadingOlder ? "Loading older…" : "Load older messages" }}
            </button>
          </div>
          <p
            v-if="
              chatState.messages.length === 0 &&
              outbox.length === 0 &&
              (hydratingFromIdb || (loadingChat && !serverLoadedForChat))
            "
            class="py-10 text-center text-xs text-muted-foreground"
          >
            Loading messages…
          </p>
          <p
            v-else-if="
              chatState.messages.length === 0 &&
              outbox.length === 0 &&
              !hydratingFromIdb &&
              (!loadingChat || serverLoadedForChat)
            "
            class="py-10 text-center text-xs text-muted-foreground"
          >
            {{
              waitingForJoin
                ? "Leave a message now or wait until they scan and join."
                : "No messages yet. Say hello."
            }}
          </p>
          <template v-for="item in messageTimeline" :key="item.message.id">
            <div
              v-if="item.showDayDivider"
              :data-day-label="item.dayLabel"
              class="my-3 flex justify-center first:mt-0"
            >
              <span class="rounded-full border border-border/80 bg-secondary/85 px-3 py-1 text-[11px] font-semibold text-muted-foreground">
                {{ item.dayLabel }}
              </span>
            </div>
            <ChatMessageBubble
              :message="item.message"
              :is-mine="item.message.sender_slot === chatState.role"
              :is-secret-note="isSecretNoteMessage(item.message)"
              :can-edit-secret-note="
                chatState.role === 'a' && waitingForJoin && Boolean(chatState.chat.short_id)
              "
              :can-mutate="canMutateMessage(item.message)"
              :is-editing="editingMessageId === item.message.id"
              :actions-visible="selectedMessageId === item.message.id"
              :is-first-in-group="item.isFirstInGroup"
              :is-last-in-group="item.isLastInGroup"
              :full-timestamp="item.fullTimestamp"
              @toggle-actions="emit('toggleMessageActions', $event)"
              @copy="emit('copyMessage', $event)"
              @edit="emit('editMessage', $event)"
              @delete="emit('deleteMessage', $event)"
              @edit-secret-note="emit('openEditNote')"
            />
          </template>
          <div v-if="outbox.length > 0" class="mt-2 space-y-1.5">
            <ChatOutboxBubble
              v-for="m in outbox"
              :key="m.clientId"
              :item="m"
              @retry="emit('retryOutbox', $event)"
              @discard="emit('discardOutbox', $event)"
            />
          </div>
        </div>

        <div
          v-if="chatState.suggestSync && !dismissedSync"
          class="surface-card flex items-center justify-between gap-3 px-4 py-3"
        >
          <span class="text-xs text-muted-foreground">
            {{ authed ? "Link this chat to your email account?" : "Access this chat on other devices?" }}
          </span>
          <div class="flex shrink-0 items-center gap-2">
            <button
              v-if="authed"
              type="button"
              class="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              @click="emit('bindAnon')"
            >
              Link
            </button>
            <button
              v-else
              type="button"
              class="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              @click="emit('signIn')"
            >
              Sign in
            </button>
            <button
              type="button"
              class="text-xs text-muted-foreground hover:text-foreground"
              @click="emit('dismissSync')"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Floating Jump to Latest button -->
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-2 opacity-0"
    >
      <div
        v-if="showJumpToBottom"
        class="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-end px-4 print:hidden"
      >
        <div class="mx-auto flex w-full max-w-2xl justify-end">
          <button
            type="button"
            class="theme-motion pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 text-xs font-semibold text-foreground shadow-lift backdrop-blur-md hover:bg-secondary"
            aria-label="Jump to latest message"
            @click="emit('jumpToBottom')"
          >
            <span
              v-if="unseenBelowCount > 0"
              class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground tabular-nums"
            >
              {{ unseenBelowCount > 99 ? "99+" : unseenBelowCount }}
            </span>
            <span v-if="unseenBelowCount > 0">new</span>
            <ChevronDown class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
