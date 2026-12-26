<script setup lang="ts">
import { computed } from "vue";
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  Loader2,
  MapPin,
  MessagesSquare,
  MoreVertical,
  Users,
} from "lucide-vue-next";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import type { ChatSummaryRow } from "~/composables/useNotifications";
import {
  formatChatListTimestamp,
  formatFullTimestamp,
} from "~/features/chats/chatTimeline";

const props = withDefaults(
  defineProps<{
    chat: ChatSummaryRow;
    title: string;
    doodleBitmap: Uint8Array | null;
    variant: "chat" | "contact" | "archived";
    unreadCount?: number;
    draftText?: string | null;
    autoDeleteLabel?: string | null;
    selectMode?: boolean;
    selected?: boolean;
    archiving?: boolean;
  }>(),
  {
    unreadCount: 0,
    draftText: null,
    autoDeleteLabel: null,
    selectMode: false,
    selected: false,
    archiving: false,
  },
);

const emit = defineEmits<{
  toggleSelect: [chatId: string];
  restore: [chat: ChatSummaryRow];
  openMenu: [chat: ChatSummaryRow];
}>();

const hasUnread = () => props.variant !== "archived" && props.unreadCount > 0;

const showPeerAvatar = computed(
  () =>
    !props.chat.waiting_for_join &&
    !props.chat.peer_deleted &&
    (props.chat.kind === "contact" || !props.doodleBitmap),
);

const peerAvatarSeed = computed(() => props.chat.peer_avatar?.seed || props.chat.id);
const peerAvatarPhotoUrl = computed(() =>
  props.chat.peer_avatar?.mode === "photo" && props.chat.peer_avatar.photo_url
    ? props.chat.peer_avatar.photo_url
    : undefined,
);
const peerAvatarFuzz = computed(() => props.chat.peer_avatar?.anonymity ?? 0);
</script>

<template>
  <li
    :class="[
      'theme-motion flex items-center gap-2.5 px-3 py-2.5 hover:bg-secondary/35',
      variant === 'chat' && unreadCount > 0 ? 'bg-primary/5' : '',
    ]"
  >
    <!-- Archived multi-select mode -->
    <button
      v-if="variant === 'archived' && selectMode"
      type="button"
      class="flex min-w-0 flex-1 items-center gap-3 text-left"
      @click="emit('toggleSelect', chat.id)"
    >
      <span
        :class="[
          'grid size-5 shrink-0 place-items-center rounded-md border',
          selected
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-background',
        ]"
      >
        <Check v-if="selected" class="size-3.5" :stroke-width="3" />
      </span>
      <div class="relative shrink-0">
        <div
          v-if="doodleBitmap && (chat.waiting_for_join || chat.kind === 'note')"
          class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
        >
          <BitmapCanvas
            :bitmap="doodleBitmap"
            :grid-size="64"
            pixel-color="#e5e0d5"
            bg-color="#171615"
            :show-border="false"
            fluid
            class="h-full w-full"
          />
        </div>
        <div
          v-else-if="showPeerAvatar"
          class="size-10 overflow-hidden rounded-full ring-1 ring-border"
        >
          <CartoonAvatar
            :seed="peerAvatarSeed"
            :size="40"
            :fuzz="peerAvatarFuzz"
            :config="chat.peer_avatar?.config ?? undefined"
            :image-url="peerAvatarPhotoUrl"
            :title="title"
          />
        </div>
        <span
          v-else
          class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground"
        >
          <Clock v-if="chat.waiting_for_join" class="size-4" aria-hidden="true" />
          <Archive v-else class="size-4" aria-hidden="true" />
        </span>
      </div>
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex items-center justify-between gap-2">
          <span class="truncate font-display text-sm font-bold text-foreground">
            {{ title }}
          </span>
          <span
            :title="formatFullTimestamp(chat.last_at) || undefined"
            class="shrink-0 text-[10px] text-muted-foreground tabular-nums"
          >
            {{ formatChatListTimestamp(chat.last_at) }}
          </span>
        </div>
        <p class="line-clamp-1 text-xs text-muted-foreground">
          <template v-if="draftText">
            <span class="font-semibold text-primary">Draft: </span>{{ draftText }}
          </template>
          <span v-else-if="chat.last_body">
            <span v-if="chat.last_from_me" class="font-medium text-foreground/75">You: </span>
            {{ chat.last_body }}
          </span>
          <span v-else class="italic">{{ chat.opener ? `“${chat.opener}”` : "No messages yet." }}</span>
        </p>
        <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            v-if="chat.kind === 'contact' || chat.my_keep"
            class="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary"
          >
            Kept
          </span>
          <span
            v-else-if="autoDeleteLabel"
            class="rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-600 dark:text-amber-400"
          >
            {{ autoDeleteLabel }}
          </span>
          <span
            v-if="chat.waiting_for_join"
            class="rounded-full bg-secondary px-2 py-0.5 font-medium text-muted-foreground"
          >
            Pending
          </span>
          <span
            v-if="chat.peer_deleted"
            class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
          >
            User deleted
          </span>
          <span
            v-else-if="chat.peer_left"
            class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
          >
            Left chat
          </span>
        </div>
      </div>
    </button>

    <!-- Standard row (Archived normal, Contact, or Chat) -->
    <template v-else>
      <NuxtLink :to="`/chat/${chat.id}`" class="flex min-w-0 flex-1 items-center gap-3">
        <div class="relative shrink-0">
          <div
            v-if="doodleBitmap && (chat.waiting_for_join || chat.kind === 'note')"
            class="size-10 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
          >
            <BitmapCanvas
              :bitmap="doodleBitmap"
              :grid-size="64"
              pixel-color="#e5e0d5"
              bg-color="#171615"
              :show-border="false"
              fluid
              class="h-full w-full"
            />
          </div>
          <div
            v-else-if="showPeerAvatar"
            class="size-10 overflow-hidden rounded-full ring-1 ring-border"
          >
            <CartoonAvatar
              :seed="peerAvatarSeed"
              :size="40"
              :fuzz="peerAvatarFuzz"
              :config="chat.peer_avatar?.config ?? undefined"
              :image-url="peerAvatarPhotoUrl"
              :title="title"
            />
          </div>
          <span
            v-else-if="variant === 'archived'"
            class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground"
          >
            <Clock v-if="chat.waiting_for_join" class="size-4" aria-hidden="true" />
            <Archive v-else class="size-4" aria-hidden="true" />
          </span>
          <span
            v-else-if="variant === 'contact'"
            class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-primary"
          >
            <Users class="size-4" aria-hidden="true" />
          </span>
          <span
            v-else
            class="grid size-10 place-items-center rounded-xl border border-border bg-secondary text-primary"
          >
            <Clock v-if="chat.waiting_for_join" class="size-4" aria-hidden="true" />
            <MessagesSquare v-else class="size-4" aria-hidden="true" />
          </span>

          <span
            v-if="hasUnread()"
            class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-rose-600 ring-2 ring-background"
            aria-hidden="true"
          />
        </div>

        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate font-display text-sm font-bold text-foreground">
              {{ title }}
            </span>
            <span
              v-if="variant === 'archived'"
              :title="formatFullTimestamp(chat.last_at) || undefined"
              class="shrink-0 text-[10px] text-muted-foreground tabular-nums"
            >
              {{ formatChatListTimestamp(chat.last_at) }}
            </span>
            <div v-else class="flex shrink-0 items-center gap-1.5">
              <span
                v-if="unreadCount > 0"
                class="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums"
              >
                {{ unreadCount > 99 ? "99+" : unreadCount }}
              </span>
              <span
                :title="formatFullTimestamp(chat.last_at) || undefined"
                class="text-[10px] text-muted-foreground tabular-nums"
              >
                {{ formatChatListTimestamp(chat.last_at) }}
              </span>
            </div>
          </div>

          <p
            :class="[
              'line-clamp-1 text-xs',
              hasUnread() && !draftText ? 'font-medium text-foreground' : 'text-muted-foreground',
            ]"
          >
            <template v-if="draftText">
              <span class="font-semibold text-primary">Draft: </span>{{ draftText }}
            </template>
            <template v-else-if="chat.last_body">
              <span v-if="chat.last_from_me" class="font-medium text-foreground/75">You: </span>
              {{ chat.last_body }}
            </template>
            <span v-else-if="variant === 'contact'" class="italic">No messages yet.</span>
            <span v-else class="italic">
              {{ chat.opener ? `“${chat.opener}”` : "No messages yet." }}
            </span>
          </p>

          <!-- Archived status pills -->
          <div
            v-if="variant === 'archived'"
            class="flex flex-wrap items-center gap-1.5 text-[10px]"
          >
            <span
              v-if="chat.kind === 'contact' || chat.my_keep"
              class="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary"
            >
              Kept
            </span>
            <span
              v-else-if="autoDeleteLabel"
              class="rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-600 dark:text-amber-400"
            >
              {{ autoDeleteLabel }}
            </span>
            <span
              v-if="chat.waiting_for_join"
              class="rounded-full bg-secondary px-2 py-0.5 font-medium text-muted-foreground"
            >
              Pending
            </span>
            <span
              v-if="chat.peer_deleted"
              class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
            >
              User deleted
            </span>
            <span
              v-else-if="chat.peer_left"
              class="rounded-full bg-amber-500/12 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400"
            >
              Left chat
            </span>
          </div>

          <!-- Contact status note -->
          <div
            v-else-if="variant === 'contact' && chat.peer_deleted"
            class="text-[10px] font-medium text-amber-600 dark:text-amber-400"
          >
            User deleted · read-only
          </div>
          <div
            v-else-if="variant === 'contact' && chat.peer_left"
            class="text-[10px] font-medium text-amber-600 dark:text-amber-400"
          >
            Left chat · read-only history
          </div>

          <!-- Active chat status metadata -->
          <div
            v-else-if="variant === 'chat'"
            class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]"
          >
            <span
              v-if="chat.peer_deleted"
              class="font-medium text-amber-600 dark:text-amber-400"
            >
              User deleted · read-only
            </span>
            <span
              v-else-if="chat.peer_left"
              class="font-medium text-amber-600 dark:text-amber-400"
            >
              Left chat · read-only
            </span>
            <span
              v-else-if="chat.waiting_for_join"
              class="font-medium text-amber-600 dark:text-amber-400"
            >
              Pending
            </span>
            <span
              v-else-if="chat.their_keep && !chat.my_keep"
              class="font-semibold text-primary"
            >
              Keep requested
            </span>
            <span
              v-else-if="chat.my_keep"
              class="font-medium text-primary/80"
            >
              Kept ✓
            </span>
            <span
              v-if="chat.radius_m"
              class="inline-flex items-center gap-0.5 text-muted-foreground"
            >
              <MapPin class="size-2.5 text-primary" aria-hidden="true" />
              <span>
                {{ chat.radius_m >= 1000 ? `${chat.radius_m / 1000} km` : `${chat.radius_m} m` }}
              </span>
            </span>
          </div>
        </div>
      </NuxtLink>

      <button
        v-if="variant === 'archived'"
        type="button"
        :disabled="archiving"
        class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-primary disabled:opacity-40"
        title="Restore chat"
        aria-label="Restore chat"
        @click="emit('restore', chat)"
      >
        <Loader2 v-if="archiving" class="size-4 animate-spin" aria-hidden="true" />
        <ArchiveRestore v-else class="size-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
        :aria-label="variant === 'contact' ? 'Contact actions' : 'Chat actions'"
        @click="emit('openMenu', chat)"
      >
        <MoreVertical class="size-4" aria-hidden="true" />
      </button>
    </template>
  </li>
</template>
