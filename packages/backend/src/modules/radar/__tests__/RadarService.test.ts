import { describe, expect, it } from "vitest";
import { DM_ALLOWANCE, HI_ALLOWANCE } from "@dropnote/contracts";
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

function setupRadar(nowMs = 1_700_000_000_000) {
  const presence = new InMemoryPresenceRepository();
  const radar = new InMemoryRadarRepository();
  const realtime = new InMemoryRealtimeAdapter();
  const push = new InMemoryPushChannelAdapter("webpush");
  const notifications = new NotificationService({
    realtime,
    pushChannels: [push],
    now: () => nowMs,
  });

  let seq = 0;
  const service = new RadarService({
    presence,
    radar,
    notifications,
    now: () => nowMs,
    generateSlugSuffix: () => `s${++seq}`,
  });

  return { presence, radar, realtime, push, service };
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

  it("manages space lifecycle, host-only authorization, offer redemptions, and lookup", async () => {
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

    // Non-host cannot toggle or delete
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
    }

    // Redeem is idempotent per contextKey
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

    // Host pause deletes live checkins
    await service.checkin("user-visitor", { deviceId: DEV_PEER }, { shortIds: [slug] });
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

    await service.checkin("user-me", { deviceId: DEV_ME }, { shortIds: ["open", "bar-1"] });
    await service.checkin("user-peer", { deviceId: DEV_PEER }, { shortIds: ["open"] });
    // user-other is far away on GPS, but shares hosted venue bar-1
    await service.checkin("user-other", { deviceId: DEV_OTHER }, { shortIds: ["open", "bar-1"] });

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

  it("handles Hi balance limit, mutual Hi chat opening, and DM auto-accept", async () => {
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
        { toDeviceId: targetId, note: `Hi #${i}`, spaceName: "Open Nearby" },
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

    // Exhaust Hi balance up to limit, test 429, then mutual Hi
    for (let i = 0; i < HI_ALLOWANCE - 1; i++) {
      const targetId = `55555555-5555-4555-8555-55555555555${i}`;
      presence.seedDevice({
        id: targetId,
        user_id: `user-hi-${i}`,
        last_seen_at: new Date(nowMs).toISOString(),
      });
      const res = await service.sendHi("user-me", { deviceId: DEV_ME }, { toDeviceId: targetId });
      expect(res.status).toBe("sent");
    }

    // DEV_PEER says Hi first, then DEV_ME responds -> mutual!
    await service.sendHi("user-peer", { deviceId: DEV_PEER }, { toDeviceId: DEV_ME });
    const mutual = await service.sendHi("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER });
    expect(mutual.status).toBe("mutual");
    expect(mutual.chatId).toBeTruthy();
    expect(realtime.inboxEvents.some((e) => e.event.type === "mutual_hi")).toBe(true);
    expect(push.deliveries.length).toBeGreaterThan(0);

    // Reverse Hi on another target when balance hits 0 triggers 429
    await expect(
      service.sendHi("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_OTHER }),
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

  it("never passes null or predictable device: anon tokens in createMutualHiChat", async () => {
    const nowMs = 1_700_000_000_000;
    const { presence, radar, service } = setupRadar(nowMs);
    let capturedInput: { anon_token_a: string | null; anon_token_b: string } | null = null;
    const origCreate = radar.createMutualHiChat.bind(radar);
    radar.createMutualHiChat = async (input) => {
      capturedInput = { anon_token_a: input.anon_token_a, anon_token_b: input.anon_token_b };
      return origCreate(input);
    };

    presence.seedDevice({ id: DEV_ME, user_id: "user-me", last_seen_at: new Date(nowMs).toISOString() });
    presence.seedDevice({ id: DEV_PEER, user_id: "user-peer", last_seen_at: new Date(nowMs).toISOString() });

    await service.sendHi("user-peer", { deviceId: DEV_PEER }, { toDeviceId: DEV_ME });
    await service.sendHi("user-me", { deviceId: DEV_ME }, { toDeviceId: DEV_PEER });

    expect(capturedInput).not.toBeNull();
    expect(capturedInput!.anon_token_a).toBeTruthy();
    expect(capturedInput!.anon_token_b).toBeTruthy();
    expect(capturedInput!.anon_token_a!.startsWith("device:")).toBe(false);
    expect(capturedInput!.anon_token_b.startsWith("device:")).toBe(false);
  });
});
