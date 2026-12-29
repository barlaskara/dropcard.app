<script setup lang="ts">
import { Clock, MessagesSquare, MoreVertical, Users } from "lucide-vue-next";
import type { ChatGetOutput } from "@dropnote/contracts";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import BackButton from "~/components/matchbox/BackButton.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { cn } from "~~/shared/utils";

defineProps<{
  chatState: ChatGetOutput;
  doodleBitmap: Uint8Array | null;
  waitingForJoin: boolean;
  showHeaderPeerAvatar: boolean;
  headerPeerAvatarSeed: string;
  headerPeerAvatarPhotoUrl?: string;
  headerPeerAvatarFuzz: number;
  peerLabel: string;
  headerSubtitle: string;
  statusDotClass: string;
}>();

const emit = defineEmits<{
  openSlip: [];
  toggleKeep: [];
  openOptions: [];
}>();
</script>

<template>
  <header class="z-20 shrink-0 border-b border-border bg-background/90 backdrop-blur-md print:hidden">
    <div class="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3.5 pb-3">
      <BackButton to="/chats" label="Chats" />
      <button
        v-if="
          doodleBitmap &&
          (waitingForJoin || chatState.chat.kind === 'note') &&
          chatState.role === 'a' &&
          chatState.chat.short_id
        "
        type="button"
        class="size-9 shrink-0 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5 transition-transform active:scale-95"
        title="Show DropCode & QR"
        aria-label="Show DropCode and QR"
        @click="emit('openSlip')"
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
      </button>
      <div
        v-else-if="doodleBitmap && (waitingForJoin || chatState.chat.kind === 'note')"
        class="size-9 shrink-0 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5"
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
        v-else-if="showHeaderPeerAvatar"
        class="size-9 shrink-0 overflow-hidden rounded-full ring-1 ring-border"
      >
        <CartoonAvatar
          :seed="headerPeerAvatarSeed"
          :size="36"
          :fuzz="headerPeerAvatarFuzz"
          :config="chatState.chat.peer_avatar?.config ?? undefined"
          :image-url="headerPeerAvatarPhotoUrl"
          :title="peerLabel"
        />
      </div>
      <span
        v-else
        class="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-primary"
        aria-hidden="true"
      >
        <Users v-if="chatState.chat.kind === 'contact'" class="size-4" />
        <Clock v-else-if="waitingForJoin" class="size-4" />
        <MessagesSquare v-else class="size-4" />
      </span>
      <div class="min-w-0 flex-1">
        <h1 class="truncate font-display text-lg font-bold leading-tight text-foreground">
          {{ peerLabel }}
        </h1>
        <p v-if="headerSubtitle" class="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          <span
            :class="cn('size-1.5 shrink-0 rounded-full', statusDotClass)"
            aria-hidden="true"
          />
          <span class="truncate">{{ headerSubtitle }}</span>
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <button
          v-if="chatState.chat.kind === 'note' && !waitingForJoin && !chatState.chat.peer_left"
          type="button"
          :title="
            chatState.chat.my_keep
              ? 'Waiting for them — tap to undo'
              : chatState.chat.their_keep
                ? 'They want to keep this chat — tap to agree'
                : 'Keep this chat as a Contact if both agree'
          "
          :class="
            cn(
              'theme-motion min-h-9 rounded-xl px-2.5 py-1.5 text-xs font-semibold',
              chatState.chat.my_keep
                ? 'border border-border bg-secondary text-muted-foreground'
                : chatState.chat.their_keep
                  ? 'animate-pulse bg-primary text-primary-foreground'
                  : 'border border-border bg-secondary text-foreground hover:bg-secondary/80',
            )
          "
          @click="emit('toggleKeep')"
        >
          {{ chatState.chat.my_keep ? "Keep ✓" : chatState.chat.their_keep ? "Accept Keep" : "Keep" }}
        </button>

        <button
          type="button"
          class="grid size-9 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground hover:text-foreground"
          title="Chat options"
          aria-label="Chat options"
          @click="emit('openOptions')"
        >
          <MoreVertical class="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  </header>
</template>
