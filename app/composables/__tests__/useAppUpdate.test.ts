import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_UPDATE_RELOAD_COOLDOWN_MS,
  _resetAppUpdateStateForTests,
  canAutoApplyOnRouteChange,
  shouldSkipAutoApplyPath,
} from "../useAppUpdate";

describe("useAppUpdate hybrid auto-apply policy", () => {
  beforeEach(() => {
    _resetAppUpdateStateForTests();
    vi.restoreAllMocks();
  });

  it("skips auto-apply on auth, host portal, and admin console routes", () => {
    expect(shouldSkipAutoApplyPath("/auth")).toBe(true);
    expect(shouldSkipAutoApplyPath("/auth/callback")).toBe(true);
    expect(shouldSkipAutoApplyPath("/portal")).toBe(true);
    expect(shouldSkipAutoApplyPath("/portal/auth")).toBe(true);
    expect(shouldSkipAutoApplyPath("/console")).toBe(true);
    expect(shouldSkipAutoApplyPath("/console/auth")).toBe(true);

    expect(shouldSkipAutoApplyPath("/")).toBe(false);
    expect(shouldSkipAutoApplyPath("/chats")).toBe(false);
    expect(shouldSkipAutoApplyPath("/radar")).toBe(false);
    expect(shouldSkipAutoApplyPath("/scan")).toBe(false);
  });

  it("auto-applies silently only on cross-page consumer route transitions while online and outside cooldown", () => {
    const nowMs = 1_700_000_000_000;

    // Ready on normal consumer tab switch
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/",
        toPath: "/chats",
        fromMatchedCount: 1,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(true);

    // Blocked when offline
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: false,
        fromPath: "/",
        toPath: "/chats",
        fromMatchedCount: 1,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(false);

    // Blocked during initial hydration (fromMatchedCount === 0)
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/",
        toPath: "/chats",
        fromMatchedCount: 0,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(false);

    // Blocked on same-path query/hash change
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/chats",
        toPath: "/chats",
        fromMatchedCount: 1,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(false);

    // Blocked when leaving or entering /auth, /portal/*, /console/*
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/chats",
        toPath: "/auth",
        fromMatchedCount: 1,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(false);
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/portal",
        toPath: "/chats",
        fromMatchedCount: 1,
        lastAppliedAt: 0,
        nowMs,
      }),
    ).toBe(false);

    // Blocked inside reload cooldown window
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/",
        toPath: "/radar",
        fromMatchedCount: 1,
        lastAppliedAt: nowMs - (APP_UPDATE_RELOAD_COOLDOWN_MS - 1000),
        nowMs,
      }),
    ).toBe(false);

    // Allowed once cooldown elapses
    expect(
      canAutoApplyOnRouteChange({
        updateAvailable: true,
        online: true,
        fromPath: "/",
        toPath: "/radar",
        fromMatchedCount: 1,
        lastAppliedAt: nowMs - APP_UPDATE_RELOAD_COOLDOWN_MS,
        nowMs,
      }),
    ).toBe(true);
  });
});
