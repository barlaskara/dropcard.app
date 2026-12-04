import { LINK_NOT_ALLOWED_CODE } from "@dropnote/contracts";
import { describe, expect, it } from "vitest";
import { HostPortalService } from "../application/HostPortalService";
import { InMemoryHostPortalRepository } from "../infra/InMemoryHostPortalRepository";

const HOST_1 = "11111111-1111-4111-8111-111111111111";
const HOST_2 = "22222222-2222-4222-8222-222222222222";

describe("HostPortalService", () => {
  it("creates an immediately active unverified org and allows creating managed Spaces & promos", async () => {
    const repo = new InMemoryHostPortalRepository();
    const service = new HostPortalService({ repo });

    // Creating Space before org onboarding is blocked cleanly
    await expect(
      service.createSpace(HOST_1, {
        shortId: "barista-zh",
        name: "Barista ZH",
        category: "cafe",
        description: "Live café Space.",
      }),
    ).rejects.toMatchObject({ details: { code: "ORG_PROFILE_REQUIRED" } });

    const { organization } = await service.upsertOrg(HOST_1, {
      businessName: "Café Barista",
      businessType: "cafe",
      city: "Zurich",
      country: "CH",
      planTier: "pro",
    });
    expect(organization.verificationStatus).toBe("unverified");
    expect(organization.planTier).toBe("pro");

    // Zero-link check on Space name/description
    await expect(
      service.createSpace(HOST_1, {
        shortId: "bad-space",
        name: "Barista",
        category: "cafe",
        description: "Visit https://spam.example",
      }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    const created = await service.createSpace(HOST_1, {
      shortId: "barista-zh",
      name: "Barista ZH",
      category: "cafe",
      description: "Live café room for real-world hellos.",
      lat: 47.3769,
      lng: 8.5417,
      radiusM: 250,
    });
    expect(created.pool.id).toBe("barista-zh");

    // Another host organization cannot mutate HOST_1's Space
    await service.upsertOrg(HOST_2, {
      businessName: "Other Bar",
      businessType: "bar",
      country: "CH",
    });
    await expect(
      service.clearSpace(HOST_2, { shortId: "barista-zh" }),
    ).rejects.toThrow(/not found/i);

    const listed = await service.listSpaces(HOST_1);
    expect(listed.spaces).toHaveLength(1);
    expect(listed.organization?.verificationStatus).toBe("unverified");
  });

  it("blocks suspended organizations from editing profiles or spaces", async () => {
    const repo = new InMemoryHostPortalRepository();
    const service = new HostPortalService({ repo });
    const { organization } = await service.upsertOrg(HOST_1, {
      businessName: "Suspended Spot",
      businessType: "bar",
      country: "CH",
    });
    repo.orgs.get(organization.id)!.verification_status = "suspended";

    await expect(
      service.createSpace(HOST_1, {
        shortId: "blocked-spot",
        name: "Blocked Spot",
        category: "bar",
        description: "Cannot launch while suspended.",
      }),
    ).rejects.toMatchObject({ details: { code: "ORG_SUSPENDED" } });
  });

  it("edits venue name, category, description, coords, and geofence with link and coord validation", async () => {
    const repo = new InMemoryHostPortalRepository();
    const service = new HostPortalService({ repo });

    await service.upsertOrg(HOST_1, {
      businessName: "Kaffeehaus",
      businessType: "cafe",
      country: "CH",
    });

    await service.createSpace(HOST_1, {
      shortId: "kaffee-zh",
      name: "Kaffeehaus",
      category: "cafe",
      description: "Meet other guests at the long oak table.",
      lat: 47.3769,
      lng: 8.5417,
      radiusM: 250,
    });

    await expect(
      service.updateSpaceSettings(HOST_1, {
        shortId: "kaffee-zh",
        name: "Visit https://evil.example",
      }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    await expect(
      service.updateSpaceSettings(HOST_1, {
        shortId: "kaffee-zh",
        lat: 47.38,
      }),
    ).rejects.toThrow(/latitude and longitude/i);

    const updated = await service.updateSpaceSettings(HOST_1, {
      shortId: "kaffee-zh",
      name: "Kaffeehaus Paradeplatz",
      category: "bar",
      description: "Evening espresso & wine social table.",
      lat: 47.3697,
      lng: 8.5389,
      radiusM: 400,
      discoverableOnMap: true,
    });

    expect(updated.pool.name).toBe("Kaffeehaus Paradeplatz");
    expect(updated.pool.category).toBe("bar");
    expect(updated.pool.blurb).toBe("Evening espresso & wine social table.");
    expect(updated.pool.lat).toBe(47.3697);
    expect(updated.pool.lng).toBe(8.5389);
    expect(updated.pool.radiusM).toBe(400);
  });
});
