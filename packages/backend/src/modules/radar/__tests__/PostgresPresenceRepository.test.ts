import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresPresenceRepository } from "../infra/PostgresPresenceRepository";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const DEV_A = "33333333-3333-4333-8333-333333333333";
const DEV_B = "44444444-4444-4444-8444-444444444444";

describe("PostgresPresenceRepository", () => {
  it("writes owned device presence in a single atomic UPDATE", async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({ rows: [], rowCount: 1 }));
    const repo = new PostgresPresenceRepository({
      getPool: () => ({ query }) as unknown as Pool,
    });

    const ok = await repo.saveOwnedDevicePresence(DEV_A, USER_A, { mb_p: 1, caption: "Hi" });
    expect(ok).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql] = query.mock.calls[0]!;
    expect(sql).toContain("UPDATE public.devices");
    expect(sql).toContain("(user_id IS NULL OR user_id = $2)");

    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const rejected = await repo.saveOwnedDevicePresence(DEV_A, USER_B, { mb_p: 1 });
    expect(rejected).toBe(false);
  });

  it("counts active chats via a single SQL COUNT(*) excluding left, frozen, and expired pending notes", async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({
      rows: [{ cnt: 3 }],
      rowCount: 1,
    }));
    const repo = new PostgresPresenceRepository({
      getPool: () => ({ query }) as unknown as Pool,
    });

    expect(await repo.countActiveChatsForUser("bad-id", 1_700_000_000_000)).toBe(0);
    expect(query).not.toHaveBeenCalled();

    const count = await repo.countActiveChatsForUser(USER_A, 1_700_000_000_000);
    expect(count).toBe(3);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("SELECT count(*)::int AS cnt");
    expect(sql).toContain("c.left_a_at IS NULL");
    expect(sql).toContain("c.left_b_at IS NULL");
    expect(sql).toContain("c.frozen_at IS NULL");
    expect(params![0]).toBe(USER_A);
  });

  it("records a wave atomically with advisory lock, quota check, and upsert inside a transaction", async () => {
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql.startsWith("SELECT from_user_id")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith("INSERT INTO public.radar_waves")) {
        return {
          rows: [
            {
              from_user_id: USER_A,
              to_user_id: USER_B,
              to_device_id: DEV_B,
              created_at: "2026-12-28T12:00:00.000Z",
              expires_at: "2026-12-29T12:00:00.000Z",
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    });
    const release = vi.fn();
    const connect = vi.fn(async () => ({ query: clientQuery, release }));
    const repo = new PostgresPresenceRepository({
      getPool: () => ({ connect }) as unknown as Pool,
    });

    const result = await repo.recordWaveAtomic({
      fromUserId: USER_A,
      fromDeviceId: DEV_A,
      toUserId: USER_B,
      toDeviceId: DEV_B,
      createdAtIso: "2026-12-28T12:00:00.000Z",
      expiresAtIso: "2026-12-29T12:00:00.000Z",
      allowance: 10,
    });

    expect(result.status).toBe("created");
    expect(result.activeWaves).toHaveLength(1);
    const statements = clientQuery.mock.calls.map((c) => c[0]);
    expect(statements[0]).toBe("BEGIN");
    expect(statements[1]).toContain("pg_advisory_xact_lock");
    expect(statements[statements.length - 1]).toBe("COMMIT");
    expect(release).toHaveBeenCalledTimes(1);
  });
});
