import { describe, expect, it } from "vitest";
import { DM_REFUND_MS, WAVE_REFUND_MS } from "@dropnote/contracts";
import {
  computeAccountBalancesFromDevices,
  haversineKm,
  haversineMeters,
  parseDevicePresence,
  serializeDevicePresence,
  spaceSlug,
} from "../domain/PresenceCodec";

describe("PresenceCodec", () => {
  it("parses and serializes presence metadata with strict coarse coordinate rounding and clamping", () => {
    const raw = serializeDevicePresence({
      mb_p: 1,
      caption: "  Coffee break",
      anonymity: 1.5, // clamped to 1
      lat: 47.376944,
      lng: 8.541722,
      radiusKm: 999, // clamped to MAX_RADAR_RADIUS_KM (50)
      filterGenders: ["woman", "nonbinary"],
      joinedSpaceIds: ["open", "cafe_zurich", "bad space!"],
      activeSpaceIds: ["cafe_zurich"],
      avatarConfig: { backIndex: 2, eyes: 1 },
    });

    const parsed = parseDevicePresence(raw);
    expect(parsed.anonymity).toBe(1);
    expect(parsed.lat).toBe(47.38);
    expect(parsed.lng).toBe(8.54);
    expect(parsed.radiusKm).toBe(50);
    expect(parsed.filterGenders).toEqual(["woman", "nonbinary"]);
    expect(parsed.joinedSpaceIds).toEqual(["open", "cafe_zurich"]);
    expect(parsed.activeSpaceIds).toEqual(["cafe_zurich"]);
    expect(parsed.avatarConfig).toEqual({ backIndex: 2, eyes: 1 });

    // Non-presence strings fall back safely
    expect(parseDevicePresence("plain-label")).toEqual({ mb_p: 1 });
    expect(parseDevicePresence(null)).toEqual({ mb_p: 1 });
  });

  it("reads legacy hiTo/hiLog keys as waveTo/waveLog fallback and serializes cleanly as waveTo/waveLog", () => {
    const nowMs = Date.now();
    const legacyJson = JSON.stringify({
      mb_p: 1,
      hiTo: ["dev-legacy"],
      hiLog: [{ toDeviceId: "dev-legacy", toUserId: "user-legacy", at: nowMs - 1000 }],
    });
    const parsed = parseDevicePresence(legacyJson);
    expect(parsed.waveTo).toEqual(["dev-legacy"]);
    expect(parsed.waveLog).toHaveLength(1);

    const reserialized = JSON.parse(serializeDevicePresence(parsed, nowMs)) as Record<
      string,
      unknown
    >;
    expect(reserialized.waveTo).toEqual(["dev-legacy"]);
    expect(reserialized.hiTo).toBeUndefined();
    expect(reserialized.hiLog).toBeUndefined();
  });

  it("computes rolling 24h Wave and DM balances across multiple devices with secondary fallback fields", () => {
    const nowMs = 1_700_000_000_000;
    const {
      balance,
      activeWaveTargetDevices,
      activeWaveTargetUsers,
      activeDmTargetUsers,
      latestMeta,
    } = computeAccountBalancesFromDevices(
      [
        {
          presence: {
            mb_p: 1,
            caption: "Primary",
            waveLog: [
              { toDeviceId: "dev-p1", toUserId: "user-p1", at: nowMs - 1000 },
              // Same target user counted once for Wave balance
              { toDeviceId: "dev-p1-alt", toUserId: "user-p1", at: nowMs - 500 },
              // Expired (> 24h) should be refunded
              { toDeviceId: "dev-expired", toUserId: "user-expired", at: nowMs - WAVE_REFUND_MS - 10 },
            ],
            dmLog: [
              { toDeviceId: "dev-dm", toUserId: "user-dm", requestId: "req-1", at: nowMs - 2000 },
              {
                toDeviceId: "dev-dm-old",
                toUserId: "user-dm-old",
                requestId: "req-old",
                at: nowMs - DM_REFUND_MS - 1,
              },
            ],
          },
        },
        {
          presence: {
            mb_p: 1,
            lat: 47.37,
            lng: 8.54,
            locationLabel: "Zurich",
            radiusKm: 20,
            anonymity: 0.45,
            avatarConfig: { hairStyle: 3 },
          },
        },
      ],
      2,
      nowMs,
    );

    expect(balance.waveRemaining).toBe(9);
    expect(balance.waveTotal).toBe(10);
    expect(balance.nextWaveRefundAt).toBe(nowMs - 1000 + WAVE_REFUND_MS);
    expect(balance.dmRemaining).toBe(2);
    expect(balance.dmTotal).toBe(3);
    expect(balance.nextDmRefundAt).toBe(nowMs - 2000 + DM_REFUND_MS);
    expect(balance.activeMatchCount).toBe(2);

    expect(activeWaveTargetDevices.has("dev-p1")).toBe(true);
    expect(activeWaveTargetUsers.has("user-p1")).toBe(true);
    expect(activeWaveTargetUsers.has("user-expired")).toBe(false);
    expect(activeDmTargetUsers.has("user-dm")).toBe(true);

    // Secondary device fallback populated missing primary fields
    expect(latestMeta.lat).toBe(47.37);
    expect(latestMeta.locationLabel).toBe("Zurich");
    expect(latestMeta.anonymity).toBe(0.45);
    expect(latestMeta.avatarConfig).toEqual({ hairStyle: 3 });
  });

  it("calculates distance and slugs cleanly", () => {
    expect(haversineKm(47.37, 8.54, 47.37, 8.54)).toBe(0);
    expect(haversineKm(47.37, 8.54, 47.4, 8.55)).toBeCloseTo(3.4, 0);
    expect(haversineMeters(47.37, 8.54, 47.37, 8.54)).toBe(0);
    expect(spaceSlug("Café Lindenhof!", "ab12")).toBe("caf-lindenhof-ab12");
  });
});
