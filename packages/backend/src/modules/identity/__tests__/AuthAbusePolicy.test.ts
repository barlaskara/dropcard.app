import { describe, expect, it } from "vitest";
import {
  buildAbuseIdentifiers,
  buildNormalizedAdminEmailSet,
  checkCallerAbuseStatus,
  evaluateAuthEmail,
  extractClientIp,
  recordDisposableEmailAttempt,
  type AbuseQueryExecutor,
} from "../domain/AuthAbusePolicy";

function createInMemoryVerificationPool(nowRef: { nowMs: number }): AbuseQueryExecutor {
  const rows = new Map<string, { value: string; expiresAtMs: number }>();

  return {
    async query(text: string, values: unknown[] = []) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();

      if (sql.startsWith("select identifier from public.auth_verifications")) {
        const targets = (values[0] as string[]) ?? [];
        const matched = targets
          .filter((id) => {
            const entry = rows.get(id);
            return entry && entry.expiresAtMs > nowRef.nowMs;
          })
          .map((id) => ({ identifier: id }));
        return { rows: matched, rowCount: matched.length };
      }

      if (sql.startsWith("select value from public.auth_verifications")) {
        const id = values[0] as string;
        const entry = rows.get(id);
        if (entry && entry.expiresAtMs > nowRef.nowMs) {
          return { rows: [{ value: entry.value }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }

      if (sql.startsWith("delete from public.auth_verifications")) {
        const id = values[0] as string;
        const existed = rows.delete(id);
        return { rows: [], rowCount: existed ? 1 : 0 };
      }

      if (sql.startsWith("insert into public.auth_verifications")) {
        const id = values[0] as string;
        const value = values[1] as string;
        const expiresAtIso = values[2] as string;
        rows.set(id, { value, expiresAtMs: Date.parse(expiresAtIso) });
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected SQL in test mock: ${sql}`);
    },
  };
}

describe("AuthAbusePolicy", () => {
  it("extracts client IP only when trustProxy is true", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-forwarded-for": "203.0.113.10, 10.0.0.1",
    });

    expect(extractClientIp(headers, false)).toBeNull();
    expect(extractClientIp(headers, true)).toBe("198.51.100.7");

    const xffOnly = new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" });
    expect(extractClientIp(xffOnly, true)).toBe("203.0.113.10");
  });

  it("blocks offending device for 24h without locking out other guests on the same café Wi-Fi IP", async () => {
    const nowRef = { nowMs: Date.parse("2026-12-03T18:00:00Z") };
    const pool = createInMemoryVerificationPool(nowRef);
    const pepper = "test-pepper-secret";

    const guest1Headers = new Headers({
      "cf-connecting-ip": "198.51.100.42",
      cookie: "mb_device=device-guest-1",
    });
    const guest2Headers = new Headers({
      "cf-connecting-ip": "198.51.100.42",
      cookie: "mb_device=device-guest-2",
    });

    const ids1 = buildAbuseIdentifiers(guest1Headers, pepper, true);
    const ids2 = buildAbuseIdentifiers(guest2Headers, pepper, true);

    await recordDisposableEmailAttempt(pool, ids1, nowRef.nowMs);

    expect(await checkCallerAbuseStatus(pool, ids1)).toBe("device_blocked");
    expect(await checkCallerAbuseStatus(pool, ids2)).toBe("ok");

    // Second attempt from guest 2 leaves guest 3 on the same IP unaffected too
    const guest3Headers = new Headers({
      "cf-connecting-ip": "198.51.100.42",
      cookie: "mb_device=device-guest-3",
    });
    const ids3 = buildAbuseIdentifiers(guest3Headers, pepper, true);
    await recordDisposableEmailAttempt(pool, ids2, nowRef.nowMs + 1000);
    expect(await checkCallerAbuseStatus(pool, ids3)).toBe("ok");
  });

  it("applies a 15-minute IP cooldown only after 3 disposable attempts within 15 minutes", async () => {
    const nowRef = { nowMs: Date.parse("2026-12-03T18:00:00Z") };
    const pool = createInMemoryVerificationPool(nowRef);
    const pepper = "test-pepper-secret";

    for (let i = 1; i <= 3; i++) {
      const ids = buildAbuseIdentifiers(
        new Headers({
          "cf-connecting-ip": "198.51.100.99",
          cookie: `mb_device=attacker-${i}`,
        }),
        pepper,
        true,
      );
      await recordDisposableEmailAttempt(pool, ids, nowRef.nowMs + i * 1000);
    }

    const freshGuestSameIp = buildAbuseIdentifiers(
      new Headers({
        "cf-connecting-ip": "198.51.100.99",
        cookie: "mb_device=fresh-guest",
      }),
      pepper,
      true,
    );
    expect(await checkCallerAbuseStatus(pool, freshGuestSameIp)).toBe("ip_cooldown");

    // Advance 16 minutes -> cooldown expires
    nowRef.nowMs += 16 * 60 * 1000;
    expect(await checkCallerAbuseStatus(pool, freshGuestSameIp)).toBe("ok");
  });

  it("allows DROPNOTE_ADMIN_EMAILS custom domains while rejecting unlisted custom domains", () => {
    const adminSet = buildNormalizedAdminEmailSet([
      "Founder+ops@dropnote.ch",
      "mod@gmail.com",
      "invalid-not-email",
      "burner@mailinator.com",
    ]);

    expect(adminSet.has("founder@dropnote.ch")).toBe(true);
    expect(adminSet.has("mod@gmail.com")).toBe(true);
    expect(adminSet.has("burner@mailinator.com")).toBe(false);

    expect(evaluateAuthEmail("founder+test@dropnote.ch", adminSet)).toEqual({
      ok: true,
      canonicalEmail: "founder@dropnote.ch",
      domain: "dropnote.ch",
      isAdmin: true,
    });

    const unlisted = evaluateAuthEmail("stranger@dropnote.ch", adminSet);
    expect(unlisted.ok).toBe(false);
    if (!unlisted.ok) {
      expect(unlisted.code).toBe("UNTRUSTED_DOMAIN");
    }

    const disposable = evaluateAuthEmail("bot@mailinator.com", adminSet);
    expect(disposable.ok).toBe(false);
    if (!disposable.ok) {
      expect(disposable.code).toBe("DISPOSABLE_DOMAIN");
    }
  });
});
