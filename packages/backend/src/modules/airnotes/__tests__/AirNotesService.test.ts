import { LINK_NOT_ALLOWED_CODE } from "@dropnote/contracts";
import { describe, expect, it } from "vitest";
import { AirNotesService } from "../application/AirNotesService";
import { InMemoryAirNotesRepository } from "../infra/InMemoryAirNotesRepository";

const AUTHOR = { userId: "11111111-1111-4111-8111-111111111111", deviceId: "dev-author", role: "user" as const };
const FRIEND = { userId: "22222222-2222-4222-8222-222222222222", deviceId: "dev-friend", role: "user" as const };
const STRANGER = { userId: "33333333-3333-4333-8333-333333333333", deviceId: "dev-stranger", role: "user" as const };
const ADMIN = { userId: "44444444-4444-4444-8444-444444444444", deviceId: "dev-admin", role: "admin" as const };

// Zurich Lindenhof coordinates
const SPOT = { lat: 47.3729, lng: 8.5407 };
// ~350m away (outside 100m unlock radius, inside 3km discovery)
const FAR_SPOT = { lat: 47.376, lng: 8.5415 };
// ~25m away (inside 100m unlock radius)
const CLOSE_SPOT = { lat: 47.3731, lng: 8.5408 };

describe("AirNotesService", () => {
  it("keeps body null until caller moves inside note radius", async () => {
    const repo = new InMemoryAirNotesRepository();
    const service = new AirNotesService({ repo });

    const created = await service.create(AUTHOR, {
      body: "Secret bench message for passersby.",
      placeLabel: "Lindenhof bench",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 100,
      visibility: "public",
      expiresInDays: 30,
    });
    expect(created.note.unlocked).toBe(true);
    expect(created.note.radiusM).toBe(100);

    // Anonymous browser at FAR_SPOT (~350m away) sees marker only, body stripped
    const farRes = await service.listNearby(null, {
      lat: FAR_SPOT.lat,
      lng: FAR_SPOT.lng,
      discoveryRadiusKm: 3,
    });
    expect(farRes.canCreate).toBe(false);
    expect(farRes.lockedCount).toBe(1);
    expect(farRes.unlockedCount).toBe(0);
    expect(farRes.notes[0]!.unlocked).toBe(false);
    expect(farRes.notes[0]!.body).toBeNull();
    expect(farRes.notes[0]!.authorDisplayHint).toBeNull();

    // Anonymous browser walks to CLOSE_SPOT (~25m away) -> unlocks text
    const closeRes = await service.listNearby(null, {
      lat: CLOSE_SPOT.lat,
      lng: CLOSE_SPOT.lng,
      discoveryRadiusKm: 3,
    });
    expect(closeRes.unlockedCount).toBe(1);
    expect(closeRes.lockedCount).toBe(0);
    expect(closeRes.notes[0]!.unlocked).toBe(true);
    expect(closeRes.notes[0]!.body).toBe("Secret bench message for passersby.");
  });

  it("enforces visibility isolation for public, friends, and private AirNotes", async () => {
    const repo = new InMemoryAirNotesRepository();
    repo.seedFriends(AUTHOR.userId, FRIEND.userId);
    const service = new AirNotesService({ repo });

    await service.create(AUTHOR, {
      body: "Public spot note",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 100,
      visibility: "public",
    });
    await service.create(AUTHOR, {
      body: "Friends-only spot note",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 100,
      visibility: "friends",
    });
    await service.create(AUTHOR, {
      body: "Private self reminder",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 100,
      visibility: "private",
    });

    const anonFeed = await service.listNearby(null, { lat: CLOSE_SPOT.lat, lng: CLOSE_SPOT.lng });
    expect(anonFeed.notes.map((n) => n.visibility)).toEqual(["public"]);

    const strangerFeed = await service.listNearby(STRANGER, { lat: CLOSE_SPOT.lat, lng: CLOSE_SPOT.lng });
    expect(strangerFeed.notes.map((n) => n.visibility)).toEqual(["public"]);

    const friendFeed = await service.listNearby(FRIEND, { lat: CLOSE_SPOT.lat, lng: CLOSE_SPOT.lng });
    expect(friendFeed.notes.map((n) => n.visibility).sort()).toEqual(["friends", "public"]);

    const authorFeed = await service.listNearby(AUTHOR, { lat: FAR_SPOT.lat, lng: FAR_SPOT.lng });
    expect(authorFeed.notes).toHaveLength(3);
  });

  it("enforces proximity verification and zero-link rules for voting & comments", async () => {
    const repo = new InMemoryAirNotesRepository();
    const service = new AirNotesService({ repo });

    await expect(
      service.create(AUTHOR, {
        body: "Check https://spam.example",
        lat: SPOT.lat,
        lng: SPOT.lng,
      }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    const { note } = await service.create(AUTHOR, {
      body: "Meet by the fountain at sunset.",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 80,
      visibility: "public",
    });

    // Outside radius -> blocked with PROXIMITY_REQUIRED
    await expect(
      service.vote(STRANGER, { airNoteId: note.id, value: 1, lat: FAR_SPOT.lat, lng: FAR_SPOT.lng }),
    ).rejects.toMatchObject({ details: { code: "PROXIMITY_REQUIRED" } });

    await expect(
      service.addComment(STRANGER, {
        airNoteId: note.id,
        body: "Am I close enough?",
        lat: FAR_SPOT.lat,
        lng: FAR_SPOT.lng,
      }),
    ).rejects.toMatchObject({ details: { code: "PROXIMITY_REQUIRED" } });

    // Inside radius -> vote and comment succeed
    const voteUp = await service.vote(STRANGER, {
      airNoteId: note.id,
      value: 1,
      lat: CLOSE_SPOT.lat,
      lng: CLOSE_SPOT.lng,
    });
    expect(voteUp.score).toBe(1);
    expect(voteUp.myVote).toBe(1);

    await expect(
      service.addComment(STRANGER, {
        airNoteId: note.id,
        body: "Look at dropnote.ch for spam",
        lat: CLOSE_SPOT.lat,
        lng: CLOSE_SPOT.lng,
      }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    const commented = await service.addComment(STRANGER, {
      airNoteId: note.id,
      body: "Great spot, just arrived!",
      lat: CLOSE_SPOT.lat,
      lng: CLOSE_SPOT.lng,
    });
    expect(commented.commentsCount).toBe(1);

    // Anonymous viewer inside radius can read comments, with canComment: false
    const anonComments = await service.listComments(null, {
      airNoteId: note.id,
      lat: CLOSE_SPOT.lat,
      lng: CLOSE_SPOT.lng,
    });
    expect(anonComments.comments).toHaveLength(1);
    expect(anonComments.canComment).toBe(false);
  });

  it("enforces active cap (50), author renewal up to 90d, and admin moderation", async () => {
    let clockMs = Date.parse("2026-12-03T12:00:00Z");
    const repo = new InMemoryAirNotesRepository();
    const service = new AirNotesService({ repo, now: () => clockMs });

    const { note } = await service.create(AUTHOR, {
      body: "Original 10-day note",
      lat: SPOT.lat,
      lng: SPOT.lng,
      expiresInDays: 10,
      visibility: "public",
    });

    // Stranger cannot renew
    await expect(service.renew(STRANGER, { airNoteId: note.id, expiresInDays: 90 })).rejects.toThrow();

    // Advance 5 days and renew for 90 days
    clockMs += 5 * 86_400_000;
    const renewed = await service.renew(AUTHOR, { airNoteId: note.id, expiresInDays: 90 });
    expect(renewed.note.expiresAt).toBe(clockMs + 90 * 86_400_000);

    // Non-admin cannot moderate; admin can hide note
    await expect(
      service.moderate(STRANGER, { action: "hide_note", targetId: note.id }),
    ).rejects.toThrow();
    await service.moderate(ADMIN, { action: "hide_note", targetId: note.id });

    const feedAfterHide = await service.listNearby(STRANGER, {
      lat: CLOSE_SPOT.lat,
      lng: CLOSE_SPOT.lng,
    });
    expect(feedAfterHide.notes).toHaveLength(0);

    // Advance past 90-day expiry -> cannot renew once expired
    clockMs += 91 * 86_400_000;
    await expect(service.renew(AUTHOR, { airNoteId: note.id, expiresInDays: 30 })).rejects.toThrow();

    // Max active cap (50 notes per user)
    for (let i = 0; i < 50; i++) {
      await service.create(FRIEND, {
        body: `Note #${i}`,
        lat: SPOT.lat,
        lng: SPOT.lng,
      });
    }
    await expect(
      service.create(FRIEND, {
        body: "Note #51",
        lat: SPOT.lat,
        lng: SPOT.lng,
      }),
    ).rejects.toThrow(/up to 50/);
  });

  it("supports GPS accuracy grace unlock, 50km discovery, and author-only note & comment editing", async () => {
    const repo = new InMemoryAirNotesRepository();
    const service = new AirNotesService({ repo });

    const { note } = await service.create(AUTHOR, {
      body: "Original lakeside note",
      placeLabel: "Pier",
      lat: SPOT.lat,
      lng: SPOT.lng,
      radiusM: 50,
      visibility: "public",
    });

    // ~85m north of SPOT: strictly outside 50m radius without accuracy grace, unlocked with 60m GPS accuracy grace
    const edgeSpot = { lat: SPOT.lat + 0.00076, lng: SPOT.lng };
    const strictLocked = await service.listNearby(STRANGER, {
      lat: edgeSpot.lat,
      lng: edgeSpot.lng,
      discoveryRadiusKm: 50,
    });
    expect(strictLocked.notes).toHaveLength(1);
    expect(strictLocked.notes[0]!.unlocked).toBe(false);

    const graceUnlocked = await service.listNearby(STRANGER, {
      lat: edgeSpot.lat,
      lng: edgeSpot.lng,
      accuracyM: 60,
      discoveryRadiusKm: 50,
    });
    expect(graceUnlocked.notes[0]!.unlocked).toBe(true);
    expect(graceUnlocked.notes[0]!.body).toBe("Original lakeside note");

    // Stranger cannot edit author's AirNote; author cannot inject links
    await expect(
      service.editNote(STRANGER, { airNoteId: note.id, body: "Hijacked" }),
    ).rejects.toThrow(/Only the creator/);

    await expect(
      service.editNote(AUTHOR, { airNoteId: note.id, body: "Visit https://spam.example" }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    const editedNote = await service.editNote(AUTHOR, {
      airNoteId: note.id,
      body: "Updated lakeside note",
      placeLabel: "North Pier",
      radiusM: 150,
      visibility: "friends",
    });
    expect(editedNote.note.body).toBe("Updated lakeside note");
    expect(editedNote.note.placeLabel).toBe("North Pier");
    expect(editedNote.note.radiusM).toBe(150);
    expect(editedNote.note.visibility).toBe("friends");
    expect(editedNote.note.editedAt).toEqual(expect.any(Number));

    // Add & edit comment
    const addedComment = await service.addComment(AUTHOR, {
      airNoteId: note.id,
      body: "Original comment",
      lat: SPOT.lat,
      lng: SPOT.lng,
    });
    await expect(
      service.editComment(STRANGER, { commentId: addedComment.comment.id, body: "Not mine" }),
    ).rejects.toThrow(/own comments/);

    const editedComment = await service.editComment(AUTHOR, {
      commentId: addedComment.comment.id,
      body: "Edited comment",
    });
    expect(editedComment.comment.body).toBe("Edited comment");
    expect(editedComment.comment.editedAt).toEqual(expect.any(Number));
  });
});
