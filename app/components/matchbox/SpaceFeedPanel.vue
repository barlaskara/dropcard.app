<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { validateTextNoLinks } from "@dropnote/contracts";
import { AlertTriangle, Flame, Loader2, MapPin, MapPinOff, PauseCircle, RefreshCw, Send } from "lucide-vue-next";
import FeedPostCard from "~/components/matchbox/FeedPostCard.vue";
import { useSpaceFeed, type SpaceFeedGeoContext } from "~/features/radar/useSpaceFeed";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    shortId: string;
    spaceName?: string;
    includePending?: boolean;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number | null;
    locationLabel?: string | null;
  }>(),
  {
    spaceName: "Space",
    includePending: false,
    lat: null,
    lng: null,
    radiusKm: null,
    locationLabel: null,
  },
);

const {
  posts,
  loading,
  error,
  sort,
  canPost,
  canModerate,
  feedPaused,
  requirePreapproval,
  checkinStatus,
  commentsByPost,
  loadingCommentsByPost,
  loadFeed,
  createPost,
  editPost,
  votePost,
  loadComments,
  addComment,
  editComment,
  moderate,
} = useSpaceFeed();

const postDraft = ref("");
const publishing = ref(false);

const geoContext = computed<SpaceFeedGeoContext>(() => ({
  lat: props.lat,
  lng: props.lng,
  radiusKm: props.radiusKm,
  locationLabel: props.locationLabel,
}));

const linkWarning = computed(() => {
  if (!postDraft.value.trim()) return null;
  const check = validateTextNoLinks(postDraft.value);
  return check.ok ? null : check.message;
});

watch(
  () => [props.shortId, sort.value, props.includePending, props.lat, props.lng, props.radiusKm] as const,
  () => {
    if (props.shortId) {
      void loadFeed(props.shortId, props.includePending, geoContext.value);
    }
  },
  { immediate: true },
);

async function handlePublish() {
  if (publishing.value || !postDraft.value.trim() || linkWarning.value) return;
  publishing.value = true;
  try {
    const ok = await createPost(props.shortId, postDraft.value, geoContext.value);
    if (ok) postDraft.value = "";
  } finally {
    publishing.value = false;
  }
}
</script>

<template>
  <div class="space-y-3.5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 class="font-display text-sm font-bold text-foreground">
          {{ spaceName }} · Public Feed
        </h3>
        <p class="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
          <span>Strictly text-only (no links) · expires automatically</span>
          <span
            v-if="shortId === 'open' && locationLabel"
            class="inline-flex items-center gap-0.5 font-semibold text-foreground"
          >
            · <MapPin class="size-3 text-primary" aria-hidden="true" />
            {{ locationLabel }} ({{ radiusKm ?? 15 }} km)
          </span>
        </p>
      </div>

      <div class="flex items-center gap-1.5">
        <div class="inline-flex rounded-xl border border-border bg-secondary p-0.5 text-[11px]">
          <button
            type="button"
            :class="
              cn(
                'rounded-lg px-2.5 py-1 font-semibold',
                sort === 'recent' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
              )
            "
            @click="sort = 'recent'"
          >
            Recent
          </button>
          <button
            type="button"
            :class="
              cn(
                'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold',
                sort === 'top' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
              )
            "
            @click="sort = 'top'"
          >
            <Flame class="size-3 text-primary" aria-hidden="true" />
            Top
          </button>
        </div>

        <button
          type="button"
          aria-label="Refresh feed"
          class="inline-flex min-h-8 items-center rounded-xl border border-border bg-secondary px-2 text-xs text-secondary-foreground hover:bg-secondary/80"
          @click="void loadFeed(shortId, includePending, geoContext)"
        >
          <RefreshCw :class="cn('size-3.5', loading && 'animate-spin')" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div
      v-if="checkinStatus === 'paused_away'"
      class="surface-card flex items-start gap-2.5 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground"
    >
      <MapPinOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
      <p>
        You stepped outside the venue&apos;s radius — your check-in is paused. Move back inside to post, comment, or vote.
      </p>
    </div>

    <div
      v-else-if="feedPaused"
      class="surface-card flex items-start gap-2.5 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground"
    >
      <PauseCircle class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
      <p>Posting in this Space is currently paused by the host.</p>
    </div>

    <form v-if="canPost" class="surface-card space-y-2.5 p-3.5" @submit.prevent="handlePublish">
      <textarea
        v-model="postDraft"
        rows="2"
        maxlength="500"
        placeholder="Share something with people here right now (text only, no links)…"
        class="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm outline-none focus-visible:border-ring"
      />
      <p v-if="linkWarning" class="flex items-center gap-1.5 text-xs font-medium text-destructive">
        <AlertTriangle class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ linkWarning }}</span>
      </p>
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] text-muted-foreground tabular-nums">
          {{ postDraft.length }}/500
          <template v-if="requirePreapproval && !canModerate"> · Host approves first</template>
        </span>
        <button
          type="submit"
          :disabled="publishing || !postDraft.trim() || Boolean(linkWarning)"
          class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-50"
        >
          <Loader2 v-if="publishing" class="size-3.5 animate-spin" aria-hidden="true" />
          <Send v-else class="size-3.5" aria-hidden="true" />
          <span>Post</span>
        </button>
      </div>
    </form>

    <div
      v-if="loading && posts.length === 0"
      class="surface-card flex items-center justify-center gap-2 p-6 text-xs text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Loading Space feed…</span>
    </div>

    <div v-else-if="error" class="surface-card p-5 text-center text-xs text-muted-foreground">
      {{ error }}
    </div>

    <div v-else-if="posts.length === 0" class="surface-card p-6 text-center text-xs text-muted-foreground">
      No posts in this Space yet — be the first to say something!
    </div>

    <div v-else class="space-y-3">
      <FeedPostCard
        v-for="post in posts"
        :key="post.id"
        :post="post"
        :can-moderate="canModerate"
        :can-interact="canPost"
        :comments="commentsByPost[post.id] ?? []"
        :loading-comments="Boolean(loadingCommentsByPost[post.id])"
        @vote="votePost"
        @edit-post="
          (postId, body, done) => {
            void editPost(postId, body).then(done);
          }
        "
        @load-comments="loadComments"
        @add-comment="
          (postId, body, done) => {
            void addComment(postId, body).then(done);
          }
        "
        @edit-comment="
          (postId, commentId, body, done) => {
            void editComment(postId, commentId, body).then(done);
          }
        "
        @moderate="(action, targetId) => void moderate(shortId, action, targetId, includePending, geoContext)"
      />
    </div>
  </div>
</template>
