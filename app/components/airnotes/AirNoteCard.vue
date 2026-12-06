<script setup lang="ts">
import { computed, ref } from "vue";
import {
  AIRNOTE_MAX_RADIUS_M,
  AIRNOTE_MIN_RADIUS_M,
  validateTextNoLinks,
  type AirNoteCommentDto,
  type AirNoteDto,
  type AirNoteEditInput,
  type AirNoteModerationActionDto,
  type AirNoteVisibilityDto,
} from "@dropnote/contracts";
import {
  AlertTriangle,
  ArrowBigDown,
  ArrowBigUp,
  Clock,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Pencil,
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
  editNote: [payload: AirNoteEditInput, done: (ok: boolean) => void];
  loadComments: [noteId: string];
  addComment: [noteId: string, body: string, done: (ok: boolean) => void];
  editComment: [noteId: string, commentId: string, body: string, done: (ok: boolean) => void];
  renew: [noteId: string, days: number];
  deleteNote: [noteId: string];
  moderate: [action: AirNoteModerationActionDto, targetId: string];
}>();

const showComments = ref(false);
const commentDraft = ref("");
const sendingComment = ref(false);

const editingNote = ref(false);
const editBody = ref("");
const editPlaceLabel = ref("");
const editVisibility = ref<AirNoteVisibilityDto>("public");
const editRadiusM = ref<number>(100);
const savingNoteEdit = ref(false);

const editingCommentId = ref<string | null>(null);
const commentEditDraft = ref("");
const savingCommentEdit = ref(false);

const VISIBILITY_OPTIONS: Array<{ value: AirNoteVisibilityDto; label: string }> = [
  { value: "public", label: "Public" },
  { value: "friends", label: "Friends" },
  { value: "private", label: "Just me" },
];

const noteEditWarning = computed(() => {
  if (!editingNote.value || !editBody.value.trim()) return null;
  const bodyCheck = validateTextNoLinks(editBody.value);
  if (!bodyCheck.ok) return bodyCheck.message;
  if (editPlaceLabel.value.trim()) {
    const labelCheck = validateTextNoLinks(editPlaceLabel.value);
    if (!labelCheck.ok) return labelCheck.message;
  }
  return null;
});

const commentEditWarning = computed(() => {
  if (!editingCommentId.value || !commentEditDraft.value.trim()) return null;
  const check = validateTextNoLinks(commentEditDraft.value);
  return check.ok ? null : check.message;
});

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

function startEditNote() {
  editBody.value = props.note.body ?? "";
  editPlaceLabel.value = props.note.placeLabel ?? "";
  editVisibility.value = props.note.visibility;
  editRadiusM.value = props.note.radiusM;
  editingNote.value = true;
}

function saveEditNote() {
  if (savingNoteEdit.value || !editBody.value.trim() || noteEditWarning.value) return;
  savingNoteEdit.value = true;
  emit(
    "editNote",
    {
      airNoteId: props.note.id,
      body: editBody.value.trim(),
      placeLabel: editPlaceLabel.value.trim() || null,
      visibility: editVisibility.value,
      radiusM: editRadiusM.value,
    },
    (ok) => {
      savingNoteEdit.value = false;
      if (ok) editingNote.value = false;
    },
  );
}

function startEditComment(comment: AirNoteCommentDto) {
  editingCommentId.value = comment.id;
  commentEditDraft.value = comment.body;
}

function saveEditComment(commentId: string) {
  if (savingCommentEdit.value || !commentEditDraft.value.trim() || commentEditWarning.value) return;
  savingCommentEdit.value = true;
  emit("editComment", props.note.id, commentId, commentEditDraft.value, (ok) => {
    savingCommentEdit.value = false;
    if (ok) editingCommentId.value = null;
  });
}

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
            <span>{{ timeAgo(note.createdAt) }}<template v-if="note.editedAt"> · edited</template></span>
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

    <!-- Inline Author Edit Form -->
    <form v-if="editingNote" class="space-y-2.5 rounded-xl border border-border bg-secondary/25 p-3" @click.stop @submit.prevent="saveEditNote">
      <div class="space-y-1">
        <label class="block text-[11px] font-semibold text-foreground" :for="`edit-airnote-${note.id}`">
          Message (text only, max 500 chars)
        </label>
        <textarea
          :id="`edit-airnote-${note.id}`"
          v-model="editBody"
          rows="3"
          maxlength="500"
          class="w-full rounded-xl border border-border bg-background p-2.5 text-sm outline-none focus-visible:border-ring"
        />
      </div>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div class="space-y-1">
          <label class="block text-[11px] font-semibold text-foreground" :for="`edit-airnote-label-${note.id}`">
            Landmark hint
          </label>
          <input
            :id="`edit-airnote-label-${note.id}`"
            v-model="editPlaceLabel"
            maxlength="80"
            placeholder="Optional spot hint"
            class="min-h-8 w-full rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
          />
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between text-[11px]">
            <span class="font-semibold text-foreground">Radius</span>
            <span class="font-mono font-bold text-primary tabular-nums">{{ editRadiusM }}m</span>
          </div>
          <input
            v-model.number="editRadiusM"
            type="range"
            :min="AIRNOTE_MIN_RADIUS_M"
            :max="AIRNOTE_MAX_RADIUS_M"
            step="25"
            class="w-full accent-primary"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1">
          <button
            v-for="opt in VISIBILITY_OPTIONS"
            :key="opt.value"
            type="button"
            :class="
              cn(
                'min-h-7 rounded-lg border px-2 text-[11px] font-semibold',
                editVisibility === opt.value
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-background text-muted-foreground',
              )
            "
            @click="editVisibility = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="min-h-8 rounded-lg border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground"
            @click="editingNote = false"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="savingNoteEdit || !editBody.trim() || Boolean(noteEditWarning)"
            class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            <Loader2 v-if="savingNoteEdit" class="size-3 animate-spin" aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>
      </div>

      <p v-if="noteEditWarning" class="flex items-center gap-1 text-xs font-medium text-destructive">
        <AlertTriangle class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ noteEditWarning }}</span>
      </p>
    </form>

    <!-- Body OR Locked Teaser -->
    <p
      v-else-if="note.unlocked && note.body !== null"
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
          v-if="!editingNote && note.body !== null"
          type="button"
          class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-secondary/70 px-2 font-medium text-secondary-foreground hover:bg-secondary"
          @click="startEditNote"
        >
          <Pencil class="size-3" aria-hidden="true" />
          Edit
        </button>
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
                {{ timeAgo(c.createdAt) }}<template v-if="c.editedAt"> · edited</template>
              </span>
              <button
                v-if="c.isMine && authed && editingCommentId !== c.id"
                type="button"
                class="text-[10px] font-semibold text-primary hover:underline"
                @click="startEditComment(c)"
              >
                Edit
              </button>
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

          <form
            v-if="editingCommentId === c.id"
            class="mt-1.5 space-y-1.5"
            @submit.prevent="saveEditComment(c.id)"
          >
            <div class="flex gap-1.5">
              <input
                v-model="commentEditDraft"
                maxlength="300"
                class="min-h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
              />
              <button
                type="button"
                class="min-h-8 rounded-lg border border-border bg-secondary px-2 text-[11px] font-semibold text-secondary-foreground"
                @click="editingCommentId = null"
              >
                Cancel
              </button>
              <button
                type="submit"
                :disabled="savingCommentEdit || !commentEditDraft.trim() || Boolean(commentEditWarning)"
                class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                Save
              </button>
            </div>
            <p v-if="commentEditWarning" class="text-[11px] text-destructive">
              {{ commentEditWarning }}
            </p>
          </form>

          <p v-else class="mt-1 whitespace-pre-wrap text-foreground/90">{{ c.body }}</p>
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
        <NuxtLink
          :to="$route.path === '/radar' ? '/auth?next=/radar' : '/auth?next=/airnotes'"
          class="font-semibold text-primary underline"
        >
          Sign in
        </NuxtLink>
        to upvote or leave a proximity-verified comment here.
      </p>
    </div>
  </article>
</template>
