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
import {
  TTL_SPACE_FEED_COMMENTS_MS,
  TTL_SPACE_FEED_POSTS_MS,
} from "~/config/cacheTtls";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import {
  dedupeInflight,
  invalidateViewCachePrefix,
  readViewCache,
  writeViewCache,
} from "~/utils/view-cache";

const FEED_CACHE_PREFIX = "space-feed:list:";
const FEED_COMMENTS_PREFIX = "space-feed:comments:";

interface CachedSpaceFeedPayload {
  posts: SpaceFeedPostDto[];
  canPost: boolean;
  canModerate: boolean;
  feedPaused: boolean;
  requirePreapproval: boolean;
  checkinStatus: SpaceFeedListOutput["checkinStatus"];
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
  const lastFeedKey = ref<string | null>(null);
  const currentShortId = ref<string | null>(null);

  function feedPrefixFor(shortId: string | null): string {
    return shortId ? `${FEED_CACHE_PREFIX}${shortId}:` : FEED_CACHE_PREFIX;
  }

  function buildFeedKey(shortId: string, includePending: boolean): string {
    return `${FEED_CACHE_PREFIX}${shortId}:${sort.value}:${includePending ? "1" : "0"}`;
  }

  function applyFeedPayload(payload: CachedSpaceFeedPayload) {
    posts.value = payload.posts;
    canPost.value = payload.canPost;
    canModerate.value = payload.canModerate;
    feedPaused.value = payload.feedPaused;
    requirePreapproval.value = payload.requirePreapproval;
    checkinStatus.value = payload.checkinStatus;
  }

  async function loadFeed(
    shortId: string,
    includePending = false,
    options?: { force?: boolean },
  ) {
    const cacheKey = buildFeedKey(shortId, includePending);
    lastFeedKey.value = cacheKey;
    currentShortId.value = shortId;

    const cached = readViewCache<CachedSpaceFeedPayload>(cacheKey, TTL_SPACE_FEED_POSTS_MS);
    if (cached) {
      applyFeedPayload(cached.data);
      error.value = null;
      if (!options?.force && cached.fresh) {
        return;
      }
    }

    loading.value = true;
    error.value = null;
    try {
      const fetchFn = () =>
        apiClient.spaceFeed.list({
          shortId,
          sort: sort.value,
          includePending,
          limit: 50,
        });
      const res = options?.force ? await fetchFn() : await dedupeInflight(cacheKey, fetchFn);
      const payload: CachedSpaceFeedPayload = {
        posts: res.posts,
        canPost: res.canPost,
        canModerate: res.canModerate,
        feedPaused: res.feedPaused,
        requirePreapproval: res.requirePreapproval,
        checkinStatus: res.checkinStatus,
      };
      if (lastFeedKey.value === cacheKey) {
        applyFeedPayload(payload);
      }
      writeViewCache(cacheKey, payload);
    } catch (e) {
      if (posts.value.length === 0) {
        error.value = sanitizeErrorMessage(e, "Could not load Space feed right now.");
        posts.value = [];
      }
    } finally {
      loading.value = false;
    }
  }

  async function createPost(shortId: string, body: string): Promise<boolean> {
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
      });
      posts.value = [res.post, ...posts.value];
      invalidateViewCachePrefix(feedPrefixFor(shortId));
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
      posts.value = posts.value.map((p) => (p.id === postId ? res.post : p));
      invalidateViewCachePrefix(feedPrefixFor(currentShortId.value));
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
      invalidateViewCachePrefix(feedPrefixFor(currentShortId.value));
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not save vote."));
    }
  }

  async function loadComments(postId: string, options?: { force?: boolean }) {
    const cacheKey = `${FEED_COMMENTS_PREFIX}${postId}`;
    const cached = readViewCache<SpaceFeedCommentDto[]>(cacheKey, TTL_SPACE_FEED_COMMENTS_MS);
    if (cached) {
      commentsByPost.value = { ...commentsByPost.value, [postId]: cached.data };
      if (!options?.force && cached.fresh) {
        return;
      }
    }

    loadingCommentsByPost.value = { ...loadingCommentsByPost.value, [postId]: true };
    try {
      const fetchFn = () => apiClient.spaceFeed.listComments({ postId });
      const res = options?.force ? await fetchFn() : await dedupeInflight(cacheKey, fetchFn);
      commentsByPost.value = { ...commentsByPost.value, [postId]: res.comments };
      writeViewCache(cacheKey, res.comments);
    } catch (e) {
      if (!commentsByPost.value[postId]?.length) {
        toast.error(sanitizeErrorMessage(e, "Could not load comments."));
      }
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
      invalidateViewCachePrefix(`${FEED_COMMENTS_PREFIX}${postId}`);
      invalidateViewCachePrefix(feedPrefixFor(currentShortId.value));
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
      invalidateViewCachePrefix(`${FEED_COMMENTS_PREFIX}${postId}`);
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
  ) {
    try {
      await apiClient.spaceFeed.moderate({ shortId, action, targetId });
      invalidateViewCachePrefix(feedPrefixFor(shortId));
      invalidateViewCachePrefix(`${FEED_COMMENTS_PREFIX}${targetId}`);
      toast.success("Moderation updated");
      await loadFeed(shortId, includePending, { force: true });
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
