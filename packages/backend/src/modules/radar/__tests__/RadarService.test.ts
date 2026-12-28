import { describe, expect, it } from "vitest";
import { DM_ALLOWANCE, WAVE_ALLOWANCE } from "@dropnote/contracts";
import {
  ForbiddenError,
  RateLimitedError,
  ValidationError,
} from "../../../kernel/errors";
import {
  InMemoryPushChannelAdapter,
  InMemoryRealtimeAdapter,
  NotificationService,
} from "../../notifications";
import {
  InMemoryPresenceRepository,
  InMemoryRadarRepository,
  RadarService,
  serializeDevicePresence,
} from "../index";

const DEV_ME = "11111111-1111-4111-8111-111111111111";
const DEV_PEER = "22222222-2222-4222-8222-222222222222";
const DEV_OTHER = "33333333-3333-4333-8333-333333333333";

function setupRadar(initialNowMs = 1_700_000_000_000) {
  let currentNowMs = initialNowMs;
  const presence = new InMemoryPresenceRepository();
  const radar = new InMemoryRadarRepository();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: () => currentNowMs,
  });

  let seq = 0;
  let clearedPostsCalled = 0;
  const service = new RadarService({
    presence,
    radar,
    notifications,
    now: () => currentNowMs,
    generateSlugSuffix: () => `s${++seq}`,
    clearSpacePosts: async () => {
      clearedPostsCalled++;
      return 3;
    },
  });

  return {
    presence,
    radar,
    realtime,
    push,
    service,
    setNow: (ms: number) => {
      currentNowMs = ms;
    },
    getClearedPostsCalled: () => clearedPostsCalled,
  };
}

describe("RadarService", () => {
  it("enforces symmetric Open Nearby GPS check-in, rounds coords, and updates on checkout", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });

    // Without GPS, "open" checkin should NOT persist a pool_checkins row
    const noGpsRes = await service.checkin(
      "user-me",
      { deviceId: DEV_ME },
      {
        shortIds: ["open"],
        joinedSpaceIds: ["open", "deleted-space"],
        activeSpaceIds: ["open"],
      },
    );
    expect(noGpsRes.ok).toBe(true);
    expect(noGpsRes.missingShortIds).toContain("deleted-space");
    expect(noGpsRes.spaceStatuses.open).toBe("outside_radius");
    expect(radar.checkins).toHaveLength(0);

    // With coarse GPS, "open" creates checkin & deletes missing space from device metadata
    const withGps = await service.checkin(
      "user-me",
      { deviceId: DEV_ME },
      {
        shortIds: ["open"],
        joinedSpaceIds: ["open"],
        activeSpaceIds: ["open"],
        lat: 47.3769,
        lng: 8.5417,
        locationLabel: "Zurich",
      },
    );
    expect(withGps.liveVisitors).toBe(1);
    expect(withGps.spaceStatuses.open).toBe("active");
    expect(radar.checkins).toHaveLength(1);
    const savedPresence = await presence.getOwnedDevicePresence(DEV_ME, "user-me");
    expect(savedPresence?.presence.lat).toBe(47.38);
    expect(savedPresence?.presence.lng).toBe(8.54);

    // Checkout pauses open while keeping open joined
    const out = await service.checkout(
      "user-me",
      { deviceId: DEV_ME },
      { shortId: "open", leave: false },
    );
    expect(out.liveVisitors).toBe(0);
    expect(out.activeSpaceIds).toEqual([]);
    expect(out.joinedSpaceIds).toEqual(["open"]);
  });

  it("enforces QR+GPS physical check-in, pauses when leaving radius, and auto-resumes on return", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service, setNow, getClearedPostsCalled } = setupRadar(nowMs);
    presence.seedDevice({ id: DEV_PEER, user_id: "user-visitor", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({ id: DEV_ME, user_id: "user-host", last_seen_at: new Date(nowMs).toISOString() });

    const created = await service.createSpace(
      "user-host",
      { deviceId: DEV_ME },
      {
        name: "Zurich Cafe",
        category: "cafe",
        lat: 47.3769,
        lng: 8.5417,
        radiusM: 200,
        checkinTtlMinutes: 60,
        discoverableOnMap: true,
      },
    );
    const slug = created.pool.id;

    // Without QR scan -> requires_qr
    const noQr = await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], lat: 47.3769, lng: 8.5417 },
    );
    expect(noQr.spaceStatuses[slug]).toBe("requires_qr");
    expect(radar.checkins).toHaveLength(0);

    // With QR scan but outside radius (~500 km away) -> outside_radius
    const farJoin = await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], qrJoinShortId: slug, lat: 48.85, lng: 2.35 },
    );
    expect(farJoin.spaceStatuses[slug]).toBe("outside_radius");
    expect(radar.checkins).toHaveLength(0);

    // With QR scan AND inside radius -> active!
    const validJoin = await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], qrJoinShortId: slug, lat: 47.377, lng: 8.5418 },
    );
    expect(validJoin.spaceStatuses[slug]).toBe("active");
    expect(validJoin.liveVisitorsBySpace[slug]).toBe(1);

    // Nearby map shows headcount pin with zero PII
    const nearby = await service.listNearbySpaces({ lat: 47.377, lng: 8.5418, radiusKm: 5 });
    expect(nearby.spaces).toHaveLength(1);
    expect(nearby.spaces[0]?.liveVisitors).toBe(1);
    expect(nearby.spaces[0]?.canJoinRemotely).toBe(false);

    // Move outside radius -> paused_away (excluded from live count & preserved)
    const walkedAway = await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], activeSpaceIds: [slug], lat: 47.45, lng: 8.65 },
    );
    expect(walkedAway.spaceStatuses[slug]).toBe("paused_away");
    expect(walkedAway.liveVisitorsBySpace[slug]).toBe(0);
    expect(radar.checkins).toHaveLength(1);
    expect(radar.checkins[0]?.paused_at).toBeTruthy();

    // Move back inside radius within TTL -> auto-resumes!
    setNow(nowMs + 5 * 60_000);
    const returned = await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], lat: 47.3769, lng: 8.5417 },
    );
    expect(returned.spaceStatuses[slug]).toBe("active");
    expect(returned.liveVisitorsBySpace[slug]).toBe(1);
    expect(radar.checkins[0]?.paused_at).toBeNull();

    // Host clears Space now (with clearPosts)
    const cleared = await service.clearSpace(
      "user-host",
      { deviceId: DEV_ME },
      { shortId: slug, clearPosts: true },
    );
    expect(cleared).toEqual({ ok: true, clearedCheckins: 1, clearedPosts: 3 });
    expect(getClearedPostsCalled()).toBe(1);
    expect(radar.checkins).toHaveLength(0);
  });

  it("manages space lifecycle, host-only authorization, multi-promo vouchers, and lookup", async () => {
    const nowMs = 1_700_000_000_000;
    const { radar, service } = setupRadar(nowMs);

    await expect(
      service.createSpace("user-host", { deviceId: DEV_ME }, { shortId: "open", name: "Reserved" }),
    ).rejects.toBeInstanceOf(ValidationError);

    const created = await service.createSpace(
      "user-host",
      { deviceId: DEV_ME },
      {
        name: "Cafe Gold",
        category: "cafe",
        offer: {
          title: "2-for-1 Espresso",
          discountLabel: "2-for-1",
          code: "gold241",
          terms: "Order together",
          active: true,
        },
      },
    );
    const slug = created.pool.id;
    expect(slug).toBe("cafe-gold-s1");
    expect(created.pool.offer?.code).toBe("GOLD241");

    // Add a second game_winner promo
    const secondOffer = await service.upsertOfferItem(
      "user-host",
      { deviceId: DEV_ME },
      {
        shortId: slug,
        offer: {
          title: "Trivia Champ Cookie",
          discountLabel: "Free Cookie",
          code: "TRIVIA1",
          terms: "Show winner badge",
          active: true,
          triggerType: "game_winner",
          maxRedemptions: 1,
        },
      },
    );
    const allOffers = await service.listOffers({ shortId: slug });
    expect(allOffers.offers).toHaveLength(2);

    // Non-host cannot toggle, update settings, or delete
    await expect(
      service.toggleSpace("user-stranger", { deviceId: DEV_OTHER }, { shortId: slug, active: false }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.deleteSpace("user-stranger", { deviceId: DEV_OTHER }, { shortId: slug }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Lookup finds active space + offer
    const looked = await service.lookupSpace(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortId: slug.toUpperCase() },
    );
    expect(looked.found).toBe(true);
    if (looked.found) {
      expect(looked.pool.hostedByMe).toBe(false);
      expect(looked.pool.offer?.code).toBe("GOLD241");
      expect(looked.pool.offers).toHaveLength(2);
    }

    // Redeem is idempotent per (offerId, contextKey)
    const r1 = await service.redeemOffer(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortId: slug, contextKey: "ctx-1" },
    );
    const r2 = await service.redeemOffer(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortId: slug, contextKey: "ctx-1" },
    );
    expect(r1).toEqual({ ok: true, alreadyRedeemed: false, redemptions: 1 });
    expect(r2).toEqual({ ok: true, alreadyRedeemed: true, redemptions: 1 });

    // Second offer can also be redeemed independently, respecting maxRedemptions=1
    const g1 = await service.redeemOffer(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortId: slug, offerId: secondOffer.offer.id, contextKey: "ctx-1" },
    );
    expect(g1).toEqual({ ok: true, alreadyRedeemed: false, redemptions: 1 });
    const g2 = await service.redeemOffer(
      "user-other",
      { deviceId: DEV_OTHER },
      { shortId: slug, offerId: secondOffer.offer.id, contextKey: "ctx-2" },
    );
    expect(g2.alreadyRedeemed).toBe(true);

    // Host pause deletes live checkins
    await service.checkin(
      "user-visitor",
      { deviceId: DEV_PEER },
      { shortIds: [slug], qrJoinShortId: slug },
    );
    expect(radar.checkins).toHaveLength(1);
    await service.toggleSpace("user-host", { deviceId: DEV_ME }, { shortId: slug, active: false });
    expect(radar.checkins).toHaveLength(0);

    await service.deleteSpace("user-host", { deviceId: DEV_ME }, { shortId: slug });
    expect(radar.spaces.some((s) => s.short_id === slug)).toBe(false);
  });

  it("filters, projects, and sorts live peers across Open Nearby and hosted spaces", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);

    presence.seedDevice({
      id: DEV_ME,
      user_id: "user-me",
      label: serializeDevicePresence({
        mb_p: 1,
        lat: 47.37,
        lng: 8.54,
        radiusKm: 10,
        activeSpaceIds: ["open", "bar-1"],
      }),
      last_seen_at: new Date(nowMs).toISOString(),
    });
    presence.seedDevice({
      id: DEV_PEER,
      user_id: "user-peer",
      label: serializeDevicePresence({
        mb_p: 1,
        lat: 47.38,
        lng: 8.54,
        anonymity: 0.9, // >= 0.85 hides profile first_name
        displayHint: "AnonOwl",
      }),
      last_seen_at: new Date(nowMs - 1000).toISOString(),
    });
    presence.seedDevice({
      id: DEV_OTHER,
      user_id: "user-other",
      label: serializeDevicePresence({
        mb_p: 1,
        lat: 48.85, // far away outside 10 km radius
        lng: 2.35,
        anonymity: 0.2,
      }),
      last_seen_at: new Date(nowMs - 2000).toISOString(),
    });

    radar.profiles.set("user-peer", {
      first_name: "SecretName",
      age: 27,
      gender: "woman",
      bio: "Bio",
      interests: ["Music"],
      photo_url: null,
      avatar_mode: "cartoon",
    });
    radar.profiles.set("user-other", {
      first_name: "Parisian",
      age: 31,
      gender: "man",
      bio: null,
      interests: [],
      photo_url: null,
      avatar_mode: "cartoon",
    });

    await service.createSpace(
      "user-host",
      { deviceId: "dev-host" },
      { shortId: "bar-1", name: "Linden Bar" },
    );

    await service.checkin("user-me", { deviceId: DEV_ME }, { shortIds: ["open", "bar-1"], qrJoinShortId: "bar-1" });
    await service.checkin("user-peer", { deviceId: DEV_PEER }, { shortIds: ["open"] });
    // user-other is far away on GPS, but shares hosted venue bar-1 (no lat/lng fence set on bar-1)
    await service.checkin("user-other", { deviceId: DEV_OTHER }, { shortIds: ["open", "bar-1"], qrJoinShortId: "bar-1" });

    const out = await service.listPeers("user-me", { deviceId: DEV_ME }, {});
    expect(out.peers).toHaveLength(2);
    // Hosted venue peer sorts before Open Nearby peer regardless of GPS distance
    expect(out.peers[0]?.id).toBe(DEV_OTHER);
    expect(out.peers[0]?.displayHint).toBe("Parisian");
    expect(out.peers[0]?.sharedSpaces.map((s) => s.id)).toEqual(["bar-1"]);

    expect(out.peers[1]?.id).toBe(DEV_PEER);
    expect(out.peers[1]?.displayHint).toBe("AnonOwl");

    // Gender filter narrows results across all spaces
    const filtered = await service.listPeers(
      "user-me",
      { deviceId: DEV_ME },
      { filterGenders: ["woman"] },
    );
    expect(filtered.peers.map((p) => p.id)).toEqual([DEV_PEER]);
  });

  it("handles Wave balance limit, mutual Wave chat opening, and DM auto-accept", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, realtime, push, service } = setupRadar(nowMs);

    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({
      id: DEV_PEER,
      user_id: "user-peer",
      last_seen_at: new Date(nowMs).toISOString(),
    });
    presence.seedDevice({
      id: DEV_OTHER,
      user_id: "user-other",
      last_seen_at: new Date(nowMs).toISOString(),
    });

    // Exhaust DM balance
    for (let i = 0; i < DM_ALLOWANCE; i++) {
      const targetId = `44444444-4444-4444-8444-44444444444${i}`;
      presence.seedDevice({
        id: targetId,
        user_id: `user-t-${i}`,
        last_seen_at: new Date(nowMs).toISOString(),
      });
      const dmRes = await service.sendDm(
        "user-me",
        { deviceId: DEV_ME },
        { toDeviceId: targetId, note: `Hello #${i}`, spaceName: "Open Nearby" },
      );
      expect(dmRes.status).toBe("pending");
    }

    await expect(
      service.sendDm(
        "user-me",
        { deviceId: DEV_ME },
        { toDeviceId: DEV_OTHER, note: "Over limit" },
      ),
    ).rejects.toBeInstanceOf(RateLimitedError);

    // Exhaust Wave balance up to limit, test 429, then mutual Wave
    for (let i = 0; i < WAVE_ALLOWANCE - 1; i++) {
      const targetId = `55555555-5555-4555-8555-55555555555${i}`;
      presence.seedDevice({
        id: targetId,
        user_id: `user-wave-${i}`,
        last_seen_at: new Date(nowMs).toISOString(),
      });
      const res = await service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: targetId });
      expect(res.status).toBe("sent");
    }

    // DEV_PEER Waves first, then DEV_ME responds -> mutual!
    await service.sendWave("user-peer", { deviceId: DEV_PEER }, { toDeviceId: DEV_ME });
    const mutual = await service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER });
    expect(mutual.status).toBe("mutual");
    expect(mutual.chatId).toBeTruthy();
    expect(realtime.inboxEvents.some((e) => e.event.type === "mutual_wave")).toBe(true);
    expect(push.deliveries.length).toBeGreaterThan(0);

    // Reverse Wave on another target when balance hits 0 triggers 429
    await expect(
      service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_OTHER }),
    ).rejects.toBeInstanceOf(RateLimitedError);

    // Reverse pending DM auto-accept test: user-t-0 replies with sendDm to DEV_ME
    const reply = await service.sendDm(
      "user-t-0",
      { deviceId: "44444444-4444-4444-8444-444444444440" },
      { toDeviceId: DEV_ME, note: "Sure, let's grab coffee!" },
    );
    expect(reply.status).toBe("connected");
    expect(reply.chatId).toBeTruthy();
    expect(radar.messages.some((m) => m.body === "Sure, let's grab coffee!")).toBe(true);
    expect(realtime.chatMessages.length).toBeGreaterThan(0);
    expect(realtime.inboxEvents.some((e) => e.event.type === "contact_accepted")).toBe(true);

    // Cross-DM reply uses caller's actual slot ("b" here) and timestamp strictly after request accept
    const replyMsg = radar.messages.find((m) => m.body === "Sure, let's grab coffee!");
    expect(replyMsg).toBeDefined();
    expect(replyMsg?.sender_slot).toBe("b");
    expect(Date.parse(replyMsg!.created_at)).toBeGreaterThan(nowMs);
  });

  it("creates mutual wave chat with device and participant ids", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    let capturedInput: {
      device_a: string;
      device_b: string;
      participant_a_id: string;
      participant_b_id: string;
      bound_at: string;
    } | null = null;
    const origCreate = radar.createMutualWaveChat.bind(radar);
    radar.createMutualWaveChat = async (input) => {
      capturedInput = input;
      return origCreate(input);
    };

    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({ id: DEV_PEER, user_id: "user-peer", last_seen_at: new Date(nowMs).toISOString() });

    await service.sendWave("user-peer", { deviceId: DEV_PEER }, { toDeviceId: DEV_ME });
    await service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER });

    expect(capturedInput).toEqual({
      device_a: DEV_ME,
      device_b: DEV_PEER,
      participant_a_id: "user-me",
      participant_b_id: "user-peer",
      bound_at: new Date(nowMs).toISOString(),
    });
  });

  it("lists nearby discoverable spaces using bounding box, verified org badge, numeric coercion, and large geofence overlap", async () => {
    const nowMs = 1_700_000_000_000;
    const { radar, service } = setupRadar(nowMs);
    let capturedBounds: { minLat: number; maxLat: number; minLng: number; maxLng: number } | undefined;
    const origFind = radar.findDiscoverableActiveSpaces.bind(radar);
    radar.findDiscoverableActiveSpaces = async (bounds) => {
      capturedBounds = bounds;
      return origFind(bounds);
    };

    radar.verifiedOrgIds.add("org-verified");
    radar.spaces.push(
      {
        id: "sp-verified",
        short_id: "verified-cafe",
        name: "Verified Café",
        category: "cafe",
        description: "Verified spot",
        host_id: null,
        host_device_id: null,
        host_org_id: "org-verified",
        lat: "47.3769" as unknown as number,
        lng: "8.5417" as unknown as number,
        radius_m: 300,
        discoverable_on_map: true,
        require_preapproval: false,
        feed_paused: false,
        checkin_ttl_minutes: 180,
        last_cleared_at: null,
        active: true,
        ends_at: null,
        created_at: new Date(nowMs).toISOString(),
      },
      {
        id: "sp-festival-overlap",
        short_id: "big-fest",
        name: "Big Festival",
        category: "festival",
        description: "Wide geofence festival",
        host_id: "user-host",
        host_device_id: DEV_ME,
        lat: 47.392, // ~1.68 km north
        lng: 8.5417,
        radius_m: 3000, // 3 km geofence overlaps 1 km search radius
        discoverable_on_map: true,
        require_preapproval: false,
        feed_paused: false,
        checkin_ttl_minutes: 180,
        last_cleared_at: null,
        active: true,
        ends_at: null,
        created_at: new Date(nowMs).toISOString(),
      },
      {
        id: "sp-far",
        short_id: "far-bar",
        name: "Geneva Lounge",
        category: "bar",
        description: "Too far",
        host_id: "user-host",
        host_device_id: DEV_ME,
        lat: 46.2044,
        lng: 6.1432,
        radius_m: 200,
        discoverable_on_map: true,
        require_preapproval: false,
        feed_paused: false,
        checkin_ttl_minutes: 180,
        last_cleared_at: null,
        active: true,
        ends_at: null,
        created_at: new Date(nowMs).toISOString(),
      },
    );

    const res = await service.listNearbySpaces({
      lat: 47.3769,
      lng: 8.5417,
      radiusKm: 1,
    });

    expect(capturedBounds).toBeDefined();
    expect(capturedBounds!.minLat).toBeLessThan(47.3769);
    expect(capturedBounds!.maxLat).toBeGreaterThan(47.3769);
    expect(res.spaces.map((s) => s.id)).toEqual(["verified-cafe", "big-fest"]);
    expect(res.spaces[0]!.verifiedVenue).toBe(true);
    expect(typeof res.spaces[0]!.lat).toBe("number");
  });

  it("blocks checkin, listPeers, sendWave, and sendDm when user has Radar disabled", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({ id: DEV_PEER, user_id: "user-peer", last_seen_at: new Date(nowMs).toISOString() });
    radar.radarEnabledByUser.set("user-me", false);

    await expect(
      service.checkin("user-me", { deviceId: DEV_ME }, { shortIds: ["open"], lat: 47.37, lng: 8.54 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", details: { code: "RADAR_DISABLED" } });
    await expect(
      service.checkin("user-me", { deviceId: DEV_ME }, { shortIds: ["open"], lat: 47.37, lng: 8.54 }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      service.listPeers("user-me", { deviceId: DEV_ME }, { shortIds: ["open"] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", details: { code: "RADAR_DISABLED" } });

    await expect(
      service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", details: { code: "RADAR_DISABLED" } });

    await expect(
      service.sendDm("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER, note: "Hi!" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", details: { code: "RADAR_DISABLED" } });

    // Once enabled, checkin succeeds
    radar.radarEnabledByUser.set("user-me", true);
    const ok = await service.checkin(
      "user-me",
      { deviceId: DEV_ME },
      { shortIds: ["open"], lat: 47.37, lng: 8.54 },
    );
    expect(ok.ok).toBe(true);
    expect(ok.spaceStatuses.open).toBe("active");
  });

  it("saves coarse coords on open check-in, writes presence once when pruning missing spaces, and deduplicates multi-device counts", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    const DEV_ME_2 = "66666666-6666-4666-8666-666666666666";
    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({ id: DEV_ME_2, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });

    let saveCount = 0;
    const origSave = presence.saveOwnedDevicePresence.bind(presence);
    presence.saveOwnedDevicePresence = async (...args) => {
      saveCount += 1;
      return origSave(...args);
    };

    const res = await service.checkin(
      "user-me",
      { deviceId: DEV_ME },
      {
        shortIds: ["open"],
        joinedSpaceIds: ["open", "gone-space"],
        activeSpaceIds: ["open", "gone-space"],
        lat: 47.3769,
        lng: 8.5417,
      },
    );
    expect(saveCount).toBe(1);
    expect(res.missingShortIds).toEqual(["gone-space"]);
    expect(radar.checkins).toHaveLength(1);
    expect(radar.checkins[0]?.lat).toBe(47.38);
    expect(radar.checkins[0]?.lng).toBe(8.54);
    const saved = await presence.getOwnedDevicePresence(DEV_ME, "user-me");
    expect(saved?.presence.joinedSpaceIds).toEqual(["open"]);
    expect(saved?.presence.activeSpaceIds).toEqual(["open"]);

    // Second device for same user checks in -> liveVisitors stays 1 (deduplicated by user_id)
    const res2 = await service.checkin(
      "user-me",
      { deviceId: DEV_ME_2 },
      { shortIds: ["open"], lat: 47.3769, lng: 8.5417 },
    );
    expect(radar.checkins).toHaveLength(2);
    expect(res2.liveVisitorsBySpace.open).toBe(1);
  });

  it("tracks waves in atomic wave store without mutating devices.label and ignores expired waveTo", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({
      id: DEV_PEER,
      user_id: "user-peer",
      label: serializeDevicePresence({
        mb_p: 1,
        waveTo: [DEV_ME], // legacy non-expiring waveTo MUST NOT trigger mutual match
      }),
      last_seen_at: new Date(nowMs).toISOString(),
    });

    const sent = await service.sendWave("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER });
    expect(sent.status).toBe("sent");
    expect(sent.chatId).toBeNull();
    expect(sent.balance.waveRemaining).toBe(WAVE_ALLOWANCE - 1);
    expect(presence.waves).toHaveLength(1);

    const myMeta = await presence.getOwnedDevicePresence(DEV_ME, "user-me");
    expect(myMeta?.presence.waveTo ?? []).toHaveLength(0);
    expect(myMeta?.presence.waveLog ?? []).toHaveLength(0);

    // listPeers passes openGeoBounds when Open Nearby + location are active
    await service.checkin("user-me", { deviceId: DEV_ME }, { shortIds: ["open"], lat: 47.37, lng: 8.54 });
    let capturedBounds: unknown;
    const origFind = radar.findLiveCheckinsBySpaceIds.bind(radar);
    radar.findLiveCheckinsBySpaceIds = async (spaceIds, sinceIso, limit, nowIso, openGeoBounds) => {
      capturedBounds = openGeoBounds;
      return origFind(spaceIds, sinceIso, limit, nowIso, openGeoBounds);
    };
    await service.listPeers("user-me", { deviceId: DEV_ME }, { shortIds: ["open"], radiusKm: 5 });
    expect(capturedBounds).toMatchObject({
      openSpaceId: "space-open",
    });
  });
});
