import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllViewCaches,
  dedupeInflight,
  invalidateViewCachePrefix,
  readViewCache,
  writeViewCache,
} from "../view-cache";

describe("view-cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    clearAllViewCaches();
  });

  afterEach(() => {
    clearAllViewCaches();
    vi.useRealTimers();
  });

  it("returns fresh hit within TTL and stale hit after TTL expires", () => {
    writeViewCache("airnotes:nearby:test", { count: 3 });

    const fresh = readViewCache<{ count: number }>("airnotes:nearby:test", 60_000);
    expect(fresh).not.toBeNull();
    expect(fresh?.fresh).toBe(true);
    expect(fresh?.data).toEqual({ count: 3 });

    vi.advanceTimersByTime(60_001);

    const stale = readViewCache<{ count: number }>("airnotes:nearby:test", 60_000);
    expect(stale).not.toBeNull();
    expect(stale?.fresh).toBe(false);
    expect(stale?.data).toEqual({ count: 3 });
  });

  it("evicts least recently used entries past the memory cap", () => {
    for (let i = 0; i < 64; i += 1) {
      writeViewCache(`k:${i}`, i);
    }
    // Touch k:0 so k:1 becomes oldest
    expect(readViewCache<number>("k:0", 60_000)?.data).toBe(0);

    writeViewCache("k:64", 64);

    expect(readViewCache<number>("k:1", 60_000)).toBeNull();
    expect(readViewCache<number>("k:0", 60_000)?.data).toBe(0);
    expect(readViewCache<number>("k:64", 60_000)?.data).toBe(64);
  });

  it("invalidates keys by prefix", () => {
    writeViewCache("airnotes:nearby:1", [1]);
    writeViewCache("airnotes:nearby:2", [2]);
    writeViewCache("airnotes:mine:u1", [9]);

    invalidateViewCachePrefix("airnotes:nearby:");

    expect(readViewCache("airnotes:nearby:1", 60_000)).toBeNull();
    expect(readViewCache("airnotes:nearby:2", 60_000)).toBeNull();
    expect(readViewCache("airnotes:mine:u1", 60_000)?.data).toEqual([9]);
  });

  it("deduplicates concurrent in-flight promises for the same key", async () => {
    let calls = 0;
    let resolveFn!: (v: string) => void;
    const factory = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        resolveFn = resolve;
      });
    };

    const p1 = dedupeInflight("radar:refresh", factory);
    const p2 = dedupeInflight("radar:refresh", factory);
    expect(calls).toBe(1);

    resolveFn("ok");
    expect(await Promise.all([p1, p2])).toEqual(["ok", "ok"]);

    // After completion, a new call runs again
    const p3 = dedupeInflight("radar:refresh", async () => {
      calls += 1;
      return "again";
    });
    expect(await p3).toBe("again");
    expect(calls).toBe(2);
  });

  it("clears all cached entries on clearAllViewCaches", () => {
    writeViewCache("radar:peers:1", ["p1"]);
    writeViewCache("profile:me", { id: "u1" });

    clearAllViewCaches();

    expect(readViewCache("radar:peers:1", 60_000)).toBeNull();
    expect(readViewCache("profile:me", 60_000)).toBeNull();
  });
});
