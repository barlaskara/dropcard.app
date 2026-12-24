import { describe, expect, it } from "vitest";
import { LINK_NOT_ALLOWED_CODE } from "@dropnote/contracts";
import { ForbiddenError, ValidationError } from "../../../kernel/errors";
import { InMemorySpaceFeedRepository, SpaceFeedService } from "../index";

function setupSpaceFeed(nowMs = 1_700_000_000_000) {
  const repo = new InMemorySpaceFeedRepository();
  repo.spaces.push({
    id: "space-cafe",
    short_id: "cafe-1",
    host_id: "user-host",
    host_device_id: "dev-host",
    active: true,
    ends_at: null,
    require_preapproval: false,
    feed_paused: false,
  });
  const service = new SpaceFeedService({
    repo,
    now: () => nowMs,
  });
  return { repo, service, nowMs };
}

describe("SpaceFeedService", () => {
  it("rejects links, enforces check-in & paused-away guards, and handles upvote/downvote toggles", async () => {
    const { repo, service, nowMs } = setupSpaceFeed();
    const nowIso = new Date(nowMs).toISOString();

    // Non-checked-in user cannot read or post in a Hosted Space
    await expect(
      service.listFeed({ userId: "user-1", deviceId: "dev-1" }, { shortId: "cafe-1" }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Check in user-1 and user-2
    repo.checkins.push(
      {
        space_id: "space-cafe",
        user_id: "user-1",
        paused_at: null,
        expires_at: new Date(nowMs + 3600_000).toISOString(),
        last_seen_at: nowIso,
      },
      {
        space_id: "space-cafe",
        user_id: "user-2",
        paused_at: null,
        expires_at: new Date(nowMs + 3600_000).toISOString(),
        last_seen_at: nowIso,
      },
    );

    // Rejects URLs in posts & comments
    try {
      await service.createPost(
        { userId: "user-1", deviceId: "dev-1" },
        { shortId: "cafe-1", body: "Check https://spam.example out" },
      );
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).details?.code).toBe(LINK_NOT_ALLOWED_CODE);
    }

    // Valid post succeeds
    const created = await service.createPost(
      { userId: "user-1", deviceId: "dev-1" },
      { shortId: "cafe-1", body: "The espresso tonic here is awesome!" },
    );
    expect(created.post.status).toBe("approved");
    expect(created.post.score).toBe(0);

    // Upvote (+1), switch to Downvote (-1), clear (0)
    const v1 = await service.votePost(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: created.post.id, value: 1 },
    );
    expect(v1).toMatchObject({ upvotes: 1, downvotes: 0, score: 1, myVote: 1 });

    const v2 = await service.votePost(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: created.post.id, value: -1 },
    );
    expect(v2).toMatchObject({ upvotes: 0, downvotes: 1, score: -1, myVote: -1 });

    const v3 = await service.votePost(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: created.post.id, value: 0 },
    );
    expect(v3).toMatchObject({ upvotes: 0, downvotes: 0, score: 0, myVote: 0 });

    // Comment creation rejects links and updates comment count
    await expect(
      service.createComment(
        { userId: "user-2", deviceId: "dev-2" },
        { postId: created.post.id, body: "join t.me/foo" },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const commented = await service.createComment(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: created.post.id, body: "Agreed, best in town!" },
    );
    expect(commented.commentsCount).toBe(1);

    // Paused-away user can read feed (canPost: false) but cannot post
    repo.checkins[0]!.paused_at = nowIso;
    const pausedFeed = await service.listFeed(
      { userId: "user-1", deviceId: "dev-1" },
      { shortId: "cafe-1" },
    );
    expect(pausedFeed.checkinStatus).toBe("paused_away");
    expect(pausedFeed.canPost).toBe(false);

    await expect(
      service.createPost(
        { userId: "user-1", deviceId: "dev-1" },
        { shortId: "cafe-1", body: "Trying while away" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("handles pre-approval queues, host moderation, mute/kick, and Open Space admin-only moderation", async () => {
    const { repo, service, nowMs } = setupSpaceFeed();
    const nowIso = new Date(nowMs).toISOString();
    repo.spaces[0]!.require_preapproval = true;
    repo.checkins.push(
      {
        space_id: "space-cafe",
        user_id: "user-1",
        paused_at: null,
        expires_at: new Date(nowMs + 3600_000).toISOString(),
        last_seen_at: nowIso,
      },
      {
        space_id: "space-cafe",
        user_id: "user-2",
        paused_at: null,
        expires_at: new Date(nowMs + 3600_000).toISOString(),
        last_seen_at: nowIso,
      },
    );

    const pending = await service.createPost(
      { userId: "user-1", deviceId: "dev-1" },
      { shortId: "cafe-1", body: "Waiting for host approval" },
    );
    expect(pending.post.status).toBe("pending");

    // Author sees own pending post; peer does not; host sees it with includePending
    const peerFeed = await service.listFeed(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "cafe-1" },
    );
    expect(peerFeed.posts).toHaveLength(0);

    const hostFeed = await service.listFeed(
      { userId: "user-host", deviceId: "dev-host" },
      { shortId: "cafe-1", includePending: true },
    );
    expect(hostFeed.posts).toHaveLength(1);
    expect(hostFeed.canModerate).toBe(true);

    // Host approves and pins
    await service.moderate(
      { userId: "user-host", deviceId: "dev-host" },
      { shortId: "cafe-1", action: "approve_post", targetId: pending.post.id },
    );
    await service.moderate(
      { userId: "user-host", deviceId: "dev-host" },
      { shortId: "cafe-1", action: "pin_post", targetId: pending.post.id },
    );
    const peerAfterApprove = await service.listFeed(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "cafe-1" },
    );
    expect(peerAfterApprove.posts).toHaveLength(1);
    expect(peerAfterApprove.posts[0]?.pinned).toBe(true);

    // Host kicks user-1 -> removes checkin and mutes user-1
    await service.moderate(
      { userId: "user-host", deviceId: "dev-host" },
      { shortId: "cafe-1", action: "kick_author", targetId: pending.post.id, reason: "Spam" },
    );
    expect(repo.checkins.some((c) => c.user_id === "user-1")).toBe(false);
    expect(await repo.isUserMuted("space-cafe", "user-1", nowIso)).toBe(true);

    // Open Space: any authed user can post, only role='admin' can moderate
    const openPost = await service.createPost(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "open", body: "Anyone around Lindenhof?" },
    );
    await expect(
      service.moderate(
        { userId: "user-host", deviceId: "dev-host", role: "user" },
        { shortId: "open", action: "hide_post", targetId: openPost.post.id },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await service.moderate(
      { userId: "user-admin", deviceId: "dev-admin", role: "admin" },
      { shortId: "open", action: "hide_post", targetId: openPost.post.id },
    );
    const openFeed = await service.listFeed(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "open" },
    );
    expect(openFeed.posts).toHaveLength(0);
  });

  it("scopes Open Space posts by location radius and allows author-only edits on posts and comments", async () => {
    const { service } = setupSpaceFeed();

    // User 1 posts in Zurich Open Space
    const zurichPost = await service.createPost(
      { userId: "user-1", deviceId: "dev-1" },
      {
        shortId: "open",
        body: "Coffee outside Paradeplatz!",
        lat: 47.3697,
        lng: 8.5389,
        locationLabel: "Paradeplatz",
      },
    );
    expect(zurichPost.post.locationLabel).toBe("Paradeplatz");
    expect(zurichPost.post.editedAt).toBeNull();

    // User 2 in Geneva (220+ km away) should not see User 1's Zurich post
    const genevaFeed = await service.listFeed(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "open", lat: 46.2044, lng: 6.1432, radiusKm: 15 },
    );
    expect(genevaFeed.posts).toHaveLength(0);

    // User 2 nearby in Zurich sees the post with distanceKm
    const zurichFeed = await service.listFeed(
      { userId: "user-2", deviceId: "dev-2" },
      { shortId: "open", lat: 47.3769, lng: 8.5417, radiusKm: 15 },
    );
    expect(zurichFeed.posts).toHaveLength(1);
    expect(zurichFeed.posts[0]?.distanceKm).toBeGreaterThan(0);

    // Author can edit own post (rejecting links)
    await expect(
      service.editPost(
        { userId: "user-1", deviceId: "dev-1" },
        { postId: zurichPost.post.id, body: "See https://bad.link" },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Other user cannot edit User 1's post
    await expect(
      service.editPost(
        { userId: "user-2", deviceId: "dev-2" },
        { postId: zurichPost.post.id, body: "Hijacked edit" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const editedPost = await service.editPost(
      { userId: "user-1", deviceId: "dev-1" },
      { postId: zurichPost.post.id, body: "Iced matcha outside Paradeplatz!" },
    );
    expect(editedPost.post.body).toBe("Iced matcha outside Paradeplatz!");
    expect(editedPost.post.editedAt).toEqual(expect.any(Number));

    // User 2 creates a comment, only User 2 can edit it
    const comment = await service.createComment(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: zurichPost.post.id, body: "On my way" },
    );

    await expect(
      service.editComment(
        { userId: "user-1", deviceId: "dev-1" },
        { commentId: comment.comment.id, body: "Not mine" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const editedComment = await service.editComment(
      { userId: "user-2", deviceId: "dev-2" },
      { commentId: comment.comment.id, body: "Be there in 5 min!" },
    );
    expect(editedComment.comment.body).toBe("Be there in 5 min!");
    expect(editedComment.comment.editedAt).toEqual(expect.any(Number));
  });

  it("filters Open Space posts by geoBounds in the repository before limit so distant cities cannot crowd out local posts", async () => {
    const { repo, service } = setupSpaceFeed();

    // Seed 1 local Zurich post
    const localPost = await service.createPost(
      { userId: "user-zurich", deviceId: "dev-z" },
      {
        shortId: "open",
        body: "Coffee near Zurich HB",
        lat: 47.3779,
        lng: 8.5402,
        locationLabel: "Zurich HB",
      },
    );

    // Seed 55 newer posts far away in Berlin (exceeding default limit 50)
    for (let i = 0; i < 55; i += 1) {
      await service.createPost(
        { userId: `user-berlin-${i}`, deviceId: `dev-b-${i}` },
        {
          shortId: "open",
          body: `Berlin post ${i}`,
          lat: 52.52,
          lng: 13.405,
          locationLabel: "Berlin",
        },
      );
    }

    let capturedBounds: unknown = undefined;
    const origListPosts = repo.listPosts.bind(repo);
    repo.listPosts = async (input) => {
      capturedBounds = input.geoBounds;
      return origListPosts(input);
    };

    const feed = await service.listFeed(
      { userId: "viewer-zurich", deviceId: "dev-v" },
      {
        shortId: "open",
        lat: 47.3779,
        lng: 8.5402,
        radiusKm: 10,
        limit: 50,
      },
    );

    expect(capturedBounds).toBeDefined();
    expect(feed.posts.some((p) => p.id === localPost.post.id)).toBe(true);
    expect(feed.posts.every((p) => p.locationLabel !== "Berlin")).toBe(true);
  });
});
