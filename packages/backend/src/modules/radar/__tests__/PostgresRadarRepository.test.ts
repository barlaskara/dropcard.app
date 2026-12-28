import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresRadarRepository } from "../infra/PostgresRadarRepository";

function createMockPool(rowsByCall: Array<Record<string, unknown>[]> = []) {
  let idx = 0;
  const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({
    rows: rowsByCall[idx++] ?? [],
    rowCount: 0,
  }));
  return { pool: { query } as unknown as Pool, query };
}

describe("PostgresRadarRepository", () => {
  it("queries public.chats in findChatsForParticipant without retired expires_at column", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const deviceId = "22222222-2222-4222-8222-222222222222";
    const chatId = "33333333-3333-4333-8333-333333333333";
    const lastActivity = new Date("2026-12-28T12:00:00.000Z");

    const { pool, query } = createMockPool([
      [
        {
          id: chatId,
          kind: "note",
          device_a: deviceId,
          device_b: null,
          participant_a_id: userId,
          participant_b_id: null,
          last_activity_at: lastActivity,
        },
      ],
    ]);

    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    const rows = await repo.findChatsForParticipant(userId, deviceId);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("FROM public.chats");
    expect(sql).not.toContain("expires_at");
    expect(params).toEqual([userId, deviceId]);
    expect(rows).toEqual([
      {
        id: chatId,
        kind: "note",
        device_a: deviceId,
        device_b: null,
        participant_a_id: userId,
        participant_b_id: null,
        last_activity_at: "2026-12-28T12:00:00.000Z",
      },
    ]);
  });

  it("inserts into public.chats in createMutualWaveChat without retired expires_at column", async () => {
    const devA = "11111111-1111-4111-8111-111111111111";
    const devB = "22222222-2222-4222-8222-222222222222";
    const userA = "33333333-3333-4333-8333-333333333333";
    const userB = "44444444-4444-4444-8444-444444444444";
    const chatId = "55555555-5555-4555-8555-555555555555";
    const boundAt = "2026-12-28T12:00:00.000Z";

    const { pool, query } = createMockPool([[{ id: chatId }]]);
    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    const created = await repo.createMutualWaveChat({
      device_a: devA,
      device_b: devB,
      participant_a_id: userA,
      participant_b_id: userB,
      bound_at: boundAt,
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("INSERT INTO public.chats");
    expect(sql).not.toContain("expires_at");
    expect(params).toEqual([devA, devB, userA, userB, boundAt]);
    expect(created).toEqual({ id: chatId });
  });

  it("checks public.users.radar_enabled in isUserRadarEnabled safely", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const { pool, query } = createMockPool([
      [{ radar_enabled: true }],
      [{ radar_enabled: false }],
      [],
    ]);
    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    expect(await repo.isUserRadarEnabled("not-a-uuid")).toBe(false);
    expect(query).not.toHaveBeenCalled();

    expect(await repo.isUserRadarEnabled(userId)).toBe(true);
    expect(await repo.isUserRadarEnabled(userId)).toBe(false);
    expect(await repo.isUserRadarEnabled(userId)).toBe(false);
    expect(query).toHaveBeenCalledTimes(3);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("SELECT radar_enabled FROM public.users");
    expect(params).toEqual([userId]);
  });

  it("uses single lower(short_id) indexed query in findSpaceByShortIdIlike", async () => {
    const spaceId = "11111111-1111-4111-8111-111111111111";
    const { pool, query } = createMockPool([
      [
        {
          id: spaceId,
          short_id: "Cafe-One",
          name: "Cafe One",
          category: "cafe",
          description: null,
          host_id: null,
          host_device_id: null,
          host_org_id: null,
          lat: null,
          lng: null,
          radius_m: 300,
          discoverable_on_map: true,
          require_preapproval: false,
          feed_paused: false,
          checkin_ttl_minutes: 180,
          last_cleared_at: null,
          active: true,
          ends_at: null,
          created_at: "2026-12-28T12:00:00.000Z",
        },
      ],
    ]);
    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    const found = await repo.findSpaceByShortIdIlike("  CAFE-ONE ");
    expect(found?.id).toBe(spaceId);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("lower(short_id) = lower($1)");
    expect(sql).not.toContain("ILIKE");
    expect(params).toEqual(["CAFE-ONE"]);
  });

  it("uses COUNT(DISTINCT COALESCE(user_id::text, visitor_key)) in live headcount queries", async () => {
    const spaceId = "11111111-1111-4111-8111-111111111111";
    const { pool, query } = createMockPool([
      [{ cnt: 4 }],
      [{ space_id: spaceId, cnt: 7 }],
    ]);
    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    const since = "2026-12-28T11:30:00.000Z";
    const now = "2026-12-28T12:00:00.000Z";
    expect(await repo.countLiveCheckins(spaceId, since, now)).toBe(4);
    expect(query.mock.calls[0]![0]).toContain("count(DISTINCT COALESCE(user_id::text, visitor_key))");

    const map = await repo.countLiveCheckinsBySpaceIds([spaceId, "invalid"], since, now);
    expect(map.get(spaceId)).toBe(7);
    const [batchSql, batchParams] = query.mock.calls[1]!;
    expect(batchSql).toContain("count(DISTINCT COALESCE(user_id::text, visitor_key))");
    expect(batchSql).toContain("GROUP BY space_id");
    expect(batchParams).toEqual([[spaceId], since, now]);
  });

  it("deduplicates UNNEST rows in upsertCheckinsBatch and applies openGeoBounds filter", async () => {
    const spaceId = "11111111-1111-4111-8111-111111111111";
    const devId = "22222222-2222-4222-8222-222222222222";
    const userId = "33333333-3333-4333-8333-333333333333";
    const { pool, query } = createMockPool([[], []]);
    const repo = new PostgresRadarRepository({
      getPool: () => pool,
      cleanupPoolArtifacts: vi.fn(),
      acceptRequest: vi.fn(),
    });

    await repo.upsertCheckinsBatch([
      {
        space_id: spaceId,
        visitor_key: `device:${devId}`,
        device_id: devId,
        user_id: userId,
        last_seen_at: "2026-12-28T12:00:00.000Z",
        paused_at: null,
        expires_at: null,
        verified_qr_at: null,
        lat: 47.37,
        lng: 8.54,
      },
      {
        space_id: spaceId,
        visitor_key: `device:${devId}`,
        device_id: devId,
        user_id: userId,
        last_seen_at: "2026-12-28T12:01:00.000Z",
        paused_at: null,
        expires_at: null,
        verified_qr_at: null,
        lat: 47.38,
        lng: 8.55,
      },
    ]);
    expect(query).toHaveBeenCalledTimes(1);
    const [upsertSql, upsertParams] = query.mock.calls[0]!;
    expect(upsertSql).toContain("UNNEST(");
    expect((upsertParams![0] as string[])).toHaveLength(1);
    expect((upsertParams![8] as number[])).toEqual([47.38]);

    await repo.findLiveCheckinsBySpaceIds(
      [spaceId],
      "2026-12-28T11:30:00.000Z",
      250,
      "2026-12-28T12:00:00.000Z",
      { openSpaceId: spaceId, minLat: 47.3, maxLat: 47.5, minLng: 8.4, maxLng: 8.7 },
    );
    const [liveSql, liveParams] = query.mock.calls[1]!;
    expect(liveSql).toContain("space_id <> $5::uuid");
    expect(liveSql).toContain("lat BETWEEN $6 AND $7");
    expect(liveParams).toEqual([
      [spaceId],
      "2026-12-28T11:30:00.000Z",
      "2026-12-28T12:00:00.000Z",
      250,
      spaceId,
      47.3,
      47.5,
      8.4,
      8.7,
    ]);
  });
});
