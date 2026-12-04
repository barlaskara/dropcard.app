import { ref } from "vue";
import {
  validateTextNoLinks,
  type FeedVoteValueDto,
  type SpaceFeedCommentDto,
  type SpaceFeedListOutput,
  type SpaceFeedModerationActionDto,
  type SpaceFeedPostDto,
} from "@dropnote/contracts";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export interface SpaceFeedGeoContext {
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  locationLabel?: string | null;
}

export function useSpaceFeed() {
  const posts = ref<SpaceFeedPostDto[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const sort = ref<"recent" | "top">("recent");
  const canPost = ref(false);
  const canModerate = ref(false);
  const feedPaused = ref(false);
  const requirePreapproval = ref(false);
  const checkinStatus = ref<SpaceFeedListOutput["checkinStatus"]>("not_checked_in");
  const commentsByPost = ref<Record<string, SpaceFeedCommentDto[]>>({});
  const loadingCommentsByPost = ref<Record<string, boolean>>({});

  async function loadFeed(
    shortId: string,
    includePending = false,
    geo: SpaceFeedGeoContext = {},
  ) {
    loading.value = true;
    error.value = null;
    try {
      const res = await apiClient.spaceFeed.list({
        shortId,
        sort: sort.value,
        includePending,
        limit: 50,
        ...(typeof geo.lat === "number" && typeof geo.lng === "number"
          ? { lat: geo.lat, lng: geo.lng, radiusKm: geo.radiusKm ?? undefined }
          : {}),
      });
      posts.value = res.posts;
      canPost.value = res.canPost;
      canModerate.value = res.canModerate;
      feedPaused.value = res.feedPaused;
      requirePreapproval.value = res.requirePreapproval;
      checkinStatus.value = res.checkinStatus;
    } catch (e) {
      error.value = sanitizeErrorMessage(e, "Could not load Space feed right now.");
      posts.value = [];
    } finally {
      loading.value = false;
    }
  }

  async function createPost(
    shortId: string,
    body: string,
    geo: SpaceFeedGeoContext = {},
  ): Promise<boolean> {
    const trimmed = body.trim();
    if (!trimmed) return false;
    const check = validateTextNoLinks(trimmed);
    if (!check.ok) {
      toast.error(check.message);
      return false;
    }
    try {
      const res = await apiClient.spaceFeed.createPost({
        shortId,
        body: trimmed,
        ...(typeof geo.lat === "number" && typeof geo.lng === "number"
          ? {
              lat: geo.lat,
              lng: geo.lng,
              locationLabel: geo.locationLabel?.trim() || null,
            }
          : {}),
      });
      posts.value = [res.post, ...posts.value];
      toast.success(
        res.post.status === "pending"
          ? "Submitted for host approval"
          : "Posted to Space feed",
      );
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not publish post."));
      return false;
    }
  }

  async function editPost(postId: string, body: string): Promise<boolean> {
    const trimmed = body.trim();
    if (!trimmed) return false;
    const check = validateTextNoLinks(trimmed);
    if (!check.ok) {
      toast.error(check.message);
      return false;
    }
    try {
      const res = await apiClient.spaceFeed.editPost({ postId, body: trimmed });
      posts.value = posts.value.map((p) =>
        p.id === postId
          ? { ...res.post, distanceKm: p.distanceKm ?? res.post.distanceKm }
          : p,
      );
      toast.success("Post updated.");
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not update post."));
      return false;
    }
  }

  async function votePost(postId: string, clickedValue: -1 | 1) {
    const target = posts.value.find((p) => p.id === postId);
    if (!target) return;
    const nextValue: FeedVoteValueDto = target.myVote === clickedValue ? 0 : clickedValue;

    try {
      const res = await apiClient.spaceFeed.vote({ postId, value: nextValue });
      posts.value = posts.value.map((p) =>
        p.id === postId
          ? {
              ...p,
              upvotes: res.upvotes,
              downvotes: res.downvotes,
              score: res.score,
              myVote: res.myVote,
            }
          : p,
      );
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not save vote."));
    }
  }

  async function loadComments(postId: string) {
    loadingCommentsByPost.value = { ...loadingCommentsByPost.value, [postId]: true };
    try {
      const res = await apiClient.spaceFeed.listComments({ postId });
      commentsByPost.value = { ...commentsByPost.value, [postId]: res.comments };
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not load comments."));
    } finally {
      loadingCommentsByPost.value = { ...loadingCommentsByPost.value, [postId]: false };
    }
  }

  async function addComment(postId: string, body: string): Promise<boolean> {
    const trimmed = body.trim();
    if (!trimmed) return false;
    const check = validateTextNoLinks(trimmed);
    if (!check.ok) {
      toast.error(check.message);
      return false;
    }
    try {
      const res = await apiClient.spaceFeed.createComment({ postId, body: trimmed });
      const prev = commentsByPost.value[postId] ?? [];
      commentsByPost.value = { ...commentsByPost.value, [postId]: [...prev, res.comment] };
      posts.value = posts.value.map((p) =>
        p.id === postId ? { ...p, commentsCount: res.commentsCount } : p,
      );
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not add comment."));
      return false;
    }
  }

  async function editComment(postId: string, commentId: string, body: string): Promise<boolean> {
    const trimmed = body.trim();
    if (!trimmed) return false;
    const check = validateTextNoLinks(trimmed);
    if (!check.ok) {
      toast.error(check.message);
      return false;
    }
    try {
      const res = await apiClient.spaceFeed.editComment({ commentId, body: trimmed });
      const prev = commentsByPost.value[postId] ?? [];
      commentsByPost.value = {
        ...commentsByPost.value,
        [postId]: prev.map((c) => (c.id === commentId ? res.comment : c)),
      };
      toast.success("Comment updated.");
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not update comment."));
      return false;
    }
  }

  async function moderate(
    shortId: string,
    action: SpaceFeedModerationActionDto,
    targetId: string,
    includePending = false,
    geo: SpaceFeedGeoContext = {},
  ) {
    try {
      await apiClient.spaceFeed.moderate({ shortId, action, targetId });
      toast.success("Moderation updated");
      await loadFeed(shortId, includePending, geo);
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Moderation action failed."));
    }
  }

  return {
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
  };
}
