<script setup lang="ts">
import { ref } from "vue";
import type {
  SpaceFeedCommentDto,
  SpaceFeedModerationActionDto,
  SpaceFeedPostDto,
} from "@dropnote/contracts";
import {
  ArrowBigDown,
  ArrowBigUp,
  Check,
  EyeOff,
  Loader2,
  MessageSquare,
  Pin,
  Send,
  ShieldAlert,
  Trash2,
  UserX,
} from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  post: SpaceFeedPostDto;
  canModerate: boolean;
  canInteract: boolean;
  comments: SpaceFeedCommentDto[];
  loadingComments?: boolean;
}>();

const emit = defineEmits<{
  vote: [postId: string, value: -1 | 1];
  loadComments: [postId: string];
  addComment: [postId: string, body: string, done: (ok: boolean) => void];
  moderate: [action: SpaceFeedModerationActionDto, targetId: string];
}>();

const showComments = ref(false);
const commentDraft = ref("");
const sendingComment = ref(false);
const showModMenu = ref(false);

function toggleComments() {
  showComments.value = !showComments.value;
  if (showComments.value) {
    emit("loadComments", props.post.id);
  }
}

function submitComment() {
  if (sendingComment.value || !commentDraft.value.trim()) return;
  sendingComment.value = true;
  emit("addComment", props.post.id, commentDraft.value, (ok) => {
    sendingComment.value = false;
    if (ok) commentDraft.value = "";
  });
}
</script>

<template>
  <article
    :class="
      cn(
        'surface-card space-y-3 p-4',
        post.pinned && 'border-primary/45 bg-primary/5',
        post.status === 'pending' && 'border-amber-500/40 bg-amber-500/5',
      )
    "
  >
    <div class="flex items-start justify-between gap-2.5">
      <div class="flex min-w-0 items-center gap-2.5">
        <CartoonAvatar
          :seed="post.authorAvatarSeed"
          :size="36"
          :config="post.authorAvatarConfig ?? undefined"
        />
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="truncate text-xs font-bold text-foreground">
              {{ post.authorDisplayHint }}
            </span>
            <span
              v-if="post.isHost"
              class="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-primary"
            >
              Host
            </span>
            <span
              v-if="post.pinned"
              class="inline-flex items-center gap-0.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary"
            >
              <Pin class="size-2.5" aria-hidden="true" />
              Pinned
            </span>
            <span
              v-if="post.status === 'pending'"
              class="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400"
            >
              Pending approval
            </span>
          </div>
          <p class="text-[10px] text-muted-foreground tabular-nums">{{ timeAgo(post.createdAt) }}</p>
        </div>
      </div>

      <button
        v-if="canModerate"
        type="button"
        class="rounded-lg border border-border bg-secondary px-2 py-1 text-[11px] font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="showModMenu = !showModMenu"
      >
        Moderate
      </button>
    </div>

    <p class="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
      {{ post.body }}
    </p>

    <div
      v-if="canModerate && showModMenu"
      class="flex flex-wrap gap-1.5 rounded-xl border border-border bg-secondary/50 p-2 text-[11px]"
    >
      <button
        v-if="post.status === 'pending'"
        type="button"
        class="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
        @click="emit('moderate', 'approve_post', post.id)"
      >
        <Check class="size-3" aria-hidden="true" />
        Approve
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium"
        @click="emit('moderate', post.pinned ? 'unpin_post' : 'pin_post', post.id)"
      >
        <Pin class="size-3" aria-hidden="true" />
        {{ post.pinned ? "Unpin" : "Pin" }}
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium"
        @click="emit('moderate', 'hide_post', post.id)"
      >
        <EyeOff class="size-3" aria-hidden="true" />
        Hide
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium text-destructive"
        @click="emit('moderate', 'delete_post', post.id)"
      >
        <Trash2 class="size-3" aria-hidden="true" />
        Delete
      </button>
      <button
        v-if="!post.isMine"
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium text-amber-600 dark:text-amber-400"
        @click="emit('moderate', 'mute_author', post.id)"
      >
        <ShieldAlert class="size-3" aria-hidden="true" />
        Mute 24h
      </button>
      <button
        v-if="!post.isMine"
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium text-destructive"
        @click="emit('moderate', 'kick_author', post.id)"
      >
        <UserX class="size-3" aria-hidden="true" />
        Kick
      </button>
    </div>

    <div class="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs">
      <div class="flex items-center gap-1">
        <button
          type="button"
          :disabled="!canInteract || post.status !== 'approved'"
          aria-label="Upvote"
          :class="
            cn(
              'theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 font-semibold tabular-nums disabled:opacity-50',
              post.myVote === 1
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
            )
          "
          @click="emit('vote', post.id, 1)"
        >
          <ArrowBigUp class="size-4" aria-hidden="true" />
        </button>

        <span class="min-w-7 text-center font-mono text-xs font-bold tabular-nums text-foreground">
          {{ post.score }}
        </span>

        <button
          type="button"
          :disabled="!canInteract || post.status !== 'approved'"
          aria-label="Downvote"
          :class="
            cn(
              'theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 font-semibold tabular-nums disabled:opacity-50',
              post.myVote === -1
                ? 'border-destructive bg-destructive/15 text-destructive'
                : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
            )
          "
          @click="emit('vote', post.id, -1)"
        >
          <ArrowBigDown class="size-4" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        class="theme-motion inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary"
        @click="toggleComments"
      >
        <MessageSquare class="size-3.5" aria-hidden="true" />
        <span class="tabular-nums">
          {{ post.commentsCount }} {{ post.commentsCount === 1 ? "comment" : "comments" }}
        </span>
      </button>
    </div>

    <div v-if="showComments" class="space-y-2.5 border-t border-border/70 pt-3">
      <div v-if="loadingComments" class="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
        <span>Loading comments…</span>
      </div>

      <div v-else-if="comments.length === 0" class="text-xs text-muted-foreground">
        No comments yet — start the conversation.
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="c in comments"
          :key="c.id"
          class="rounded-xl border border-border/70 bg-secondary/35 p-2.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-foreground">
              {{ c.authorDisplayHint }}
              <span v-if="c.isHost" class="ml-1 text-[10px] font-bold uppercase text-primary">
                Host
              </span>
            </span>
            <div class="flex items-center gap-2">
              <span class="text-[10px] text-muted-foreground tabular-nums">
                {{ timeAgo(c.createdAt) }}
              </span>
              <button
                v-if="canModerate"
                type="button"
                class="text-[10px] font-semibold text-destructive hover:underline"
                @click="emit('moderate', 'delete_comment', c.id)"
              >
                Delete
              </button>
            </div>
          </div>
          <p class="mt-1 whitespace-pre-wrap text-foreground/90">{{ c.body }}</p>
        </div>
      </div>

      <form v-if="canInteract" class="flex gap-2" @submit.prevent="submitComment">
        <input
          v-model="commentDraft"
          maxlength="300"
          placeholder="Add a text-only comment (no links)…"
          class="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
        />
        <button
          type="submit"
          :disabled="sendingComment || !commentDraft.trim()"
          aria-label="Send comment"
          class="theme-motion inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-3 text-primary-foreground disabled:opacity-50"
        >
          <Loader2 v-if="sendingComment" class="size-3.5 animate-spin" aria-hidden="true" />
          <Send v-else class="size-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  </article>
</template>
