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
});
