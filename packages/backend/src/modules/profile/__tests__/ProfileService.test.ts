import { describe, expect, it } from "vitest";
import { InMemoryObjectStorageAdapter } from "../../../kernel/storage";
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

    // Mode-aware default anonymity when neither profile nor device presence sets one
    repo.profiles.set("user-cartoon-default", {
      id: "user-cartoon-default",
      first_name: "Sam",
      age: null,
      photo_url: null,
      gender: null,
      bio: null,
      avatar_mode: "cartoon",
      interests: [],
    });
    expect((await service.get("user-cartoon-default")).anonymity).toBe(0);

    repo.profiles.set("user-photo-default", {
      id: "user-photo-default",
      first_name: "Taylor",
      age: null,
      photo_url: "/api/profile/avatar/11111111-1111-1111-1111-111111111111/avatar-1.jpg",
      gender: null,
      bio: null,
      avatar_mode: "photo",
      interests: [],
    });
    expect((await service.get("user-photo-default")).anonymity).toBe(0.2);
  });

  it("normalizes blank firstName, mirrors avatar fields onto profiles, and enforces device ownership", async () => {
    const repo = new InMemoryProfileRepository();
    repo.devices.set("dev-owned-by-other", { user_id: "user-other", anonymity: 0.2 });
    repo.devices.set("dev-mine", { user_id: null, anonymity: 0.2 });

    const service = new ProfileService({ repo });

    // Avatar-only update mirrors fields onto public.profiles and syncs owned device presence
    await service.update(
      "user-1",
      { anonymity: 0.65, avatarSeed: "seed-1", avatarConfig: { hairStyle: 3 } },
      { deviceId: "dev-mine" },
    );
    expect(repo.upsertCalls).toBe(1);
    expect(repo.profiles.get("user-1")).toMatchObject({
      avatar_seed: "seed-1",
      avatar_config: { hairStyle: 3 },
      anonymity: 0.65,
    });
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
    expect(repo.upsertCalls).toBe(3);
    const saved = repo.profiles.get("user-1");
    expect(saved?.first_name).toBeNull();
    expect(saved?.age).toBe(30);
    expect(saved?.interests).toEqual(["Art"]);
  });

  it("prunes superseded avatar objects on photoUrl save while ignoring non-photo edits", async () => {
    const userId = "11111111-1111-1111-1111-111111111111";
    const repo = new InMemoryProfileRepository();
    const storage = new InMemoryObjectStorageAdapter();
    await storage.putObject({
      key: `${userId}/avatar-100.jpg`,
      body: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
    });
    await storage.putObject({
      key: `${userId}/avatar-200.png`,
      body: new Uint8Array([4, 5, 6]),
      contentType: "image/png",
    });

    const service = new ProfileService({ repo, objectStorage: storage });

    // Bio-only edit must not touch S3
    await service.update(userId, { bio: "Updated bio" });
    await new Promise((r) => setTimeout(r, 10));
    expect(storage.keys()).toHaveLength(2);

    // Saving avatar-200.png prunes avatar-100.jpg while keeping avatar-200.png
    await service.update(userId, {
      photoUrl: `/api/profile/avatar/${userId}/avatar-200.png`,
      avatarMode: "photo",
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(storage.keys()).toEqual([`${userId}/avatar-200.png`]);

    // Clearing photoUrl to null prunes remaining avatar object(s)
    await service.update(userId, { photoUrl: null, avatarMode: "cartoon" });
    await new Promise((r) => setTimeout(r, 10));
    expect(storage.keys()).toEqual([]);
  });

  it("defaults radar_enabled to false and persists opt-in/opt-out updates", async () => {
    const userId = "22222222-2222-4222-8222-222222222222";
    const repo = new InMemoryProfileRepository();
    const service = new ProfileService({ repo });

    expect((await service.get(userId)).radar_enabled).toBe(false);

    await service.update(userId, { radarEnabled: true });
    expect((await service.get(userId)).radar_enabled).toBe(true);

    await service.update(userId, { radarEnabled: false });
    expect((await service.get(userId)).radar_enabled).toBe(false);
  });
});
