<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  AirNoteCommentDto,
  AirNoteDto,
  AirNoteModerationActionDto,
} from "@dropnote/contracts";
import {
  ArrowBigDown,
  ArrowBigUp,
  Clock,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  Unlock,
  Users,
} from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { timeAgo } from "~~/shared/matchbox/time";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  note: AirNoteDto;
  authed: boolean;
  canModerate: boolean;
  comments: AirNoteCommentDto[];
  loadingComments?: boolean;
  selected?: boolean;
  isMyManageView?: boolean;
}>();

const emit = defineEmits<{
  select: [noteId: string];
  vote: [noteId: string, value: -1 | 1];
  loadComments: [noteId: string];
  addComment: [noteId: string, body: string, done: (ok: boolean) => void];
  renew: [noteId: string, days: number];
  deleteNote: [noteId: string];
  moderate: [action: AirNoteModerationActionDto, targetId: string];
}>();

const showComments = ref(false);
const commentDraft = ref("");
const sendingComment = ref(false);

const expiryLabel = computed(() => {
  const diffMs = props.note.expiresAt - Date.now();
  if (diffMs <= 0) return "Expired";
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) return `${Math.max(1, hours)}h left`;
  const days = Math.ceil(hours / 24);
  return `${days}d left`;
});

const distanceGapText = computed(() => {
  if (props.note.distanceM === null) return `${props.note.radiusM}m radius`;
  if (props.note.unlocked) return `${props.note.distanceM}m away · Unlocked`;
  const gap = Math.max(1, props.note.distanceM - props.note.radiusM);
  return `Walk ${gap < 1000 ? `${gap} m` : `${(gap / 1000).toFixed(1)} km`} closer to unlock`;
});

const visibilityMeta = computed(() => {
  if (props.note.visibility === "friends") {
    return { label: "Friends", icon: Users };
  }
  if (props.note.visibility === "private") {
    return { label: "Private", icon: Lock };
  }
  return { label: "Public", icon: Globe };
});

function toggleComments() {
  showComments.value = !showComments.value;
  if (showComments.value) {
    emit("loadComments", props.note.id);
  }
}

function submitComment() {
  if (sendingComment.value || !commentDraft.value.trim()) return;
  sendingComment.value = true;
  emit("addComment", props.note.id, commentDraft.value, (ok) => {
    sendingComment.value = false;
    if (ok) commentDraft.value = "";
  });
}
</script>

<template>
  <article
    :class="
      cn(
        'surface-card space-y-3 p-4 transition-colors',
        selected && 'border-primary/60 ring-1 ring-primary/30',
        note.unlocked ? 'bg-card' : 'bg-secondary/25',
      )
    "
    @click="emit('select', note.id)"
  >
    <!-- Header Metadata -->
    <div class="flex items-start justify-between gap-2.5">
      <div class="flex min-w-0 items-center gap-2.5">
        <CartoonAvatar
          v-if="note.unlocked && note.authorAvatarSeed"
          :seed="note.authorAvatarSeed"
          :size="36"
          :config="note.authorAvatarConfig ?? undefined"
        />
        <div
          v-else
          class="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-secondary text-muted-foreground"
        >
          <Lock class="size-4" aria-hidden="true" />
        </div>

        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="truncate text-xs font-bold text-foreground">
              {{
                note.unlocked
                  ? note.authorDisplayHint || "Visitor"
                  : note.placeLabel || "Locked AirNote"
              }}
            </span>

            <span
              class="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground"
            >
              <component :is="visibilityMeta.icon" class="size-2.5" aria-hidden="true" />
              {{ visibilityMeta.label }}
            </span>

            <span
              v-if="note.isMine"
              class="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary"
            >
              Yours
            </span>

            <span
              v-if="note.status === 'hidden'"
              class="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400"
            >
              Hidden
            </span>
          </div>

          <p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground tabular-nums">
            <span v-if="note.placeLabel && note.unlocked" class="inline-flex items-center gap-0.5 font-medium text-foreground/80">
              <MapPin class="size-2.5 text-primary" aria-hidden="true" />
              {{ note.placeLabel }}
            </span>
            <span>{{ timeAgo(note.createdAt) }}</span>
            <span class="inline-flex items-center gap-0.5">
              <Clock class="size-2.5" aria-hidden="true" />
              {{ expiryLabel }}
            </span>
          </p>
        </div>
      </div>

      <span
        :class="
          cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums',
            note.unlocked
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'border border-border bg-secondary text-muted-foreground',
          )
        "
      >
        <Unlock v-if="note.unlocked" class="size-2.5" aria-hidden="true" />
        <Lock v-else class="size-2.5" aria-hidden="true" />
        {{ note.radiusM }}m
      </span>
    </div>

    <!-- Body OR Locked Teaser -->
    <p
      v-if="note.unlocked && note.body !== null"
      class="whitespace-pre-wrap text-sm leading-relaxed text-foreground"
    >
      {{ note.body }}
    </p>
    <div
      v-else
      class="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-background/70 p-3 text-xs"
    >
      <div class="space-y-0.5">
        <p class="font-semibold text-foreground">{{ distanceGapText }}</p>
        <p class="text-[11px] text-muted-foreground">
          Hidden until your GPS enters the {{ note.radiusM }}m spot radius.
        </p>
      </div>
      <span class="font-mono text-xs font-bold tabular-nums text-muted-foreground">
        {{ note.distanceM !== null ? `${note.distanceM} m` : "Locked" }}
      </span>
    </div>

    <!-- Author / Admin Actions -->
    <div
      v-if="note.isMine || canModerate"
      class="flex flex-wrap items-center gap-1.5 text-[11px]"
      @click.stop
    >
      <template v-if="note.isMine">
        <button
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-secondary/70 px-2 font-medium text-secondary-foreground hover:bg-secondary"
          @click="emit('renew', note.id, 30)"
        >
          <RefreshCw class="size-3" aria-hidden="true" />
          Renew +30d
        </button>
        <button
          v-if="isMyManageView"
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-secondary/70 px-2 font-medium text-secondary-foreground hover:bg-secondary"
          @click="emit('renew', note.id, 90)"
        >
          Max 90d
        </button>
        <button
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 font-medium text-destructive hover:bg-destructive/10"
          @click="emit('deleteNote', note.id)"
        >
          <Trash2 class="size-3" aria-hidden="true" />
          Delete
        </button>
      </template>

      <template v-if="canModerate && !note.isMine">
        <button
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 font-medium text-foreground"
          @click="emit('moderate', 'hide_note', note.id)"
        >
          <EyeOff class="size-3" aria-hidden="true" />
          Hide
        </button>
        <button
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 font-medium text-destructive"
          @click="emit('moderate', 'delete_note', note.id)"
        >
          <Trash2 class="size-3" aria-hidden="true" />
          Remove
        </button>
      </template>
    </div>

    <!-- Vote & Comments Bar -->
    <div
      class="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs"
      @click.stop
    >
      <div class="flex items-center gap-1">
        <button
          type="button"
          :disabled="!authed || !note.unlocked || note.status !== 'active' || isMyManageView"
          aria-label="Upvote"
          :class="
            cn(
              'theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 font-semibold tabular-nums disabled:opacity-45',
              note.myVote === 1
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
            )
          "
          @click="emit('vote', note.id, 1)"
        >
          <ArrowBigUp class="size-4" aria-hidden="true" />
        </button>

        <span class="min-w-7 text-center font-mono text-xs font-bold tabular-nums text-foreground">
          {{ note.score }}
        </span>

        <button
          type="button"
          :disabled="!authed || !note.unlocked || note.status !== 'active' || isMyManageView"
          aria-label="Downvote"
          :class="
            cn(
              'theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 font-semibold tabular-nums disabled:opacity-45',
              note.myVote === -1
                ? 'border-destructive bg-destructive/15 text-destructive'
                : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground',
            )
          "
          @click="emit('vote', note.id, -1)"
        >
          <ArrowBigDown class="size-4" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        :disabled="!note.unlocked || isMyManageView"
        class="theme-motion inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary disabled:opacity-50"
        @click="toggleComments"
      >
        <MessageSquare class="size-3.5" aria-hidden="true" />
        <span class="tabular-nums">
          {{ note.commentsCount }} {{ note.commentsCount === 1 ? "comment" : "comments" }}
        </span>
      </button>
    </div>

    <!-- Proximity-Verified Comments Thread -->
    <div
      v-if="showComments && note.unlocked && !isMyManageView"
      class="space-y-2.5 border-t border-border/70 pt-3"
      @click.stop
    >
      <div v-if="loadingComments" class="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
        <span>Loading comments…</span>
      </div>

      <div v-else-if="comments.length === 0" class="text-xs text-muted-foreground">
        No on-spot comments yet — leave the first reply.
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="c in comments"
          :key="c.id"
          class="rounded-xl border border-border/70 bg-secondary/35 p-2.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-foreground">{{ c.authorDisplayHint }}</span>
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

      <form v-if="authed" class="flex gap-2" @submit.prevent="submitComment">
        <input
          v-model="commentDraft"
          maxlength="300"
          placeholder="Add a proximity-verified comment (no links)…"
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
      <p v-else class="text-[11px] text-muted-foreground">
        <NuxtLink to="/auth?next=/airnotes" class="font-semibold text-primary underline">
          Sign in
        </NuxtLink>
        to upvote or leave a proximity-verified comment here.
      </p>
    </div>
  </article>
</template>
