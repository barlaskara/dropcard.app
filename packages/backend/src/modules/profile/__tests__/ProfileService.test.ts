import { describe, expect, it } from "vitest";
import { InMemoryProfileRepository, ProfileService } from "../index";

describe("ProfileService", () => {
  it("merges profile fields with account context and normalizes avatar_mode fallback", async () => {
    const repo = new InMemoryProfileRepository();
    repo.profiles.set("user-1", {
      id: "user-1",
      first_name: "Alex",
      age: 29,
      photo_url: null,
      gender: "nonbinary",
      bio: "Hello",
      cartoon_url: null,
      avatar_mode: "photo",
      interests: ["Coffee", "Music"],
    });
    repo.contexts.set("user-1", {
      balance: {
        waveRemaining: 8,
        waveTotal: 10,
        nextWaveRefundAt: null,
        dmRemaining: 2,
        dmTotal: 3,
        nextDmRefundAt: null,
        activeMatchCount: 1,
      },
      location: { lat: 47.37, lng: 8.54, label: "Zurich" },
      radiusKm: 15,
      joinedSpaceIds: ["open", "cafe-1"],
      activeSpaceIds: ["open"],
      filters: { genders: ["woman", "nonbinary"], minAge: 22, maxAge: 38 },
      avatarConfig: { backIndex: 2, eyes: 1 },
      anonymity: 0.4,
    });

    const service = new ProfileService({ repo });
    const profile = await service.get("user-1");

    expect(profile).toMatchObject({
      id: "user-1",
      first_name: "Alex",
      age: 29,
      avatar_mode: "cartoon", // falls back when photo_url is null
      avatar_config: { backIndex: 2, eyes: 1 },
      anonymity: 0.4,
      radiusKm: 15,
      location: { lat: 47.37, lng: 8.54, label: "Zurich" },
      interests: ["Coffee", "Music"],
    });
  });

  it("normalizes blank firstName, skips profile upsert for avatar-only patches, and enforces device ownership", async () => {
    const repo = new InMemoryProfileRepository();
    repo.devices.set("dev-owned-by-other", { user_id: "user-other", anonymity: 0.2 });
    repo.devices.set("dev-mine", { user_id: null, anonymity: 0.2 });

    const service = new ProfileService({ repo });

    // Avatar-only update should not upsert profile row unnecessarily
    await service.update(
      "user-1",
      { anonymity: 0.65, avatarSeed: "seed-1", avatarConfig: { hairStyle: 3 } },
      { deviceId: "dev-mine" },
    );
    expect(repo.upsertCalls).toBe(0);
    expect(repo.devices.get("dev-mine")).toMatchObject({
      user_id: "user-1",
      anonymity: 0.65,
      avatarSeed: "seed-1",
      avatarConfig: { hairStyle: 3 },
    });

    // Strict ownership boundary: refusing to mutate a device belonging to another user
    await service.update(
      "user-1",
      { anonymity: 0.9 },
      { deviceId: "dev-owned-by-other" },
    );
    expect(repo.devices.get("dev-owned-by-other")?.anonymity).toBe(0.2);

    // Blank firstName normalizes to null while partial fields upsert
    await service.update("user-1", { firstName: "", age: 30, interests: ["Art"] });
    expect(repo.upsertCalls).toBe(1);
    const saved = repo.profiles.get("user-1");
    expect(saved?.first_name).toBeNull();
    expect(saved?.age).toBe(30);
    expect(saved?.interests).toEqual(["Art"]);
  });
});
