import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresAirNotesRepository } from "../infra/PostgresAirNotesRepository";

function createMockPool(rowsByCall: Array<Record<string, unknown>[]> = []) {
  let idx = 0;
  const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({
    rows: rowsByCall[idx++] ?? [],
    rowCount: 0,
  }));
  return { pool: { query } as unknown as Pool, query };
}

describe("PostgresAirNotesRepository", () => {
  it("queries contact_requests using from_user and to_user (not from_user_id/to_user_id)", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const friendA = "22222222-2222-4222-8222-222222222222";
    const friendB = "33333333-3333-4333-8333-333333333333";

    const { pool, query } = createMockPool([
      [{ friend_id: friendA }, { friend_id: friendB }, { friend_id: friendA }],
    ]);
    const repo = new PostgresAirNotesRepository(() => pool);

    const friends = await repo.findFriendUserIds(userId);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("cr.from_user");
    expect(sql).toContain("cr.to_user");
    expect(sql).not.toContain("from_user_id");
    expect(sql).not.toContain("to_user_id");
    expect(params).toEqual([userId]);
    expect(friends).toEqual(new Set([friendA, friendB]));
  });

  it("queries public.air_notes in listNearbyCandidates with edited_at and deterministic ordering", async () => {
    const { pool, query } = createMockPool([
      [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          author_user_id: "11111111-1111-4111-8111-111111111111",
          author_device_id: "dev-1",
          first_name: "Ada",
          device_label: null,
          visibility: "public",
          body: "Hidden treasure near the fountain",
          place_label: "Lindenhof",
          lat: 47.3729,
          lng: 8.5407,
          radius_m: 100,
          status: "active",
          upvotes: 2,
          downvotes: 0,
          score: 2,
          my_vote: 0,
          comments_count: 1,
          expires_at: "2026-12-31T00:00:00.000Z",
          edited_at: null,
          created_at: "2026-12-04T10:00:00.000Z",
        },
      ],
    ]);
    const repo = new PostgresAirNotesRepository(() => pool);

    const rows = await repo.listNearbyCandidates({
      minLat: 47.3,
      maxLat: 47.4,
      minLng: 8.5,
      maxLng: 8.6,
      viewerUserId: null,
      includeHidden: false,
      nowIso: "2026-12-04T12:00:00.000Z",
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql] = query.mock.calls[0]!;
    expect(sql).toContain("FROM public.air_notes an");
    expect(sql).toContain("an.edited_at");
    expect(sql).toContain("ORDER BY an.created_at DESC");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.author_display_hint).toBe("Ada");
    expect(rows[0]!.edited_at).toBeNull();
  });
});
