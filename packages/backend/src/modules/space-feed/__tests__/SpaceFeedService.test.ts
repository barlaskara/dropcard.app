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

  it("handles pre-approval queues, host moderation, and mute/kick", async () => {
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
  });

  it("rejects Open Space feed reads, posts, and moderation with OPEN_SPACE_FEED_DISABLED", async () => {
    const { service } = setupSpaceFeed();

    for (const slug of ["open", "OPEN"]) {
      await expect(
        service.listFeed({ userId: "user-1", deviceId: "dev-1" }, { shortId: slug }),
      ).rejects.toMatchObject({
        name: "ForbiddenError",
        details: { code: "OPEN_SPACE_FEED_DISABLED" },
      });

      await expect(
        service.createPost(
          { userId: "user-1", deviceId: "dev-1" },
          { shortId: slug, body: "Trying to post in open space" },
        ),
      ).rejects.toMatchObject({
        name: "ForbiddenError",
        details: { code: "OPEN_SPACE_FEED_DISABLED" },
      });

      await expect(
        service.moderate(
          { userId: "user-admin", deviceId: "dev-admin", role: "admin" },
          {
            shortId: slug,
            action: "hide_post",
            targetId: "00000000-0000-4000-8000-000000000001",
          },
        ),
      ).rejects.toMatchObject({
        name: "ForbiddenError",
        details: { code: "OPEN_SPACE_FEED_DISABLED" },
      });
    }
  });

  it("allows author-only edits on hosted venue Space posts and comments with link checks", async () => {
    const { repo, service, nowMs } = setupSpaceFeed();
    const nowIso = new Date(nowMs).toISOString();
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

    const post = await service.createPost(
      { userId: "user-1", deviceId: "dev-1" },
      { shortId: "cafe-1", body: "Coffee outside Paradeplatz!" },
    );
    expect(post.post.editedAt).toBeNull();

    await expect(
      service.editPost(
        { userId: "user-1", deviceId: "dev-1" },
        { postId: post.post.id, body: "See https://bad.link" },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      service.editPost(
        { userId: "user-2", deviceId: "dev-2" },
        { postId: post.post.id, body: "Hijacked edit" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const editedPost = await service.editPost(
      { userId: "user-1", deviceId: "dev-1" },
      { postId: post.post.id, body: "Iced matcha outside Paradeplatz!" },
    );
    expect(editedPost.post.body).toBe("Iced matcha outside Paradeplatz!");
    expect(editedPost.post.editedAt).toEqual(expect.any(Number));

    const comment = await service.createComment(
      { userId: "user-2", deviceId: "dev-2" },
      { postId: post.post.id, body: "On my way" },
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
});
