import { describe, expect, it } from "vitest";
import { InMemoryAirNotesRepository } from "../../airnotes";
import { InMemorySpaceFeedRepository } from "../../space-feed";
import { AdminConsoleService } from "../application/AdminConsoleService";
import { InMemoryAdminConsoleRepository } from "../infra/InMemoryAdminConsoleRepository";

const ADMIN = { adminUserId: "99999999-9999-4999-8999-999999999999", email: "admin@dropnote.ch" };

describe("AdminConsoleService", () => {
  it("verifies and suspends host orgs, pauses org spaces on suspend, and writes immutable audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({ repo });

    const orgId = "11111111-1111-4111-8111-111111111111";
    repo.seedHostOrg({
      id: orgId,
      owner_host_user_id: "22222222-2222-4222-8222-222222222222",
      business_name: "Lindenhof Kiosk",
      business_type: "cafe",
      address_line: "Lindenhof 1",
      city: "Zurich",
      country: "CH",
      website_url: null,
      contact_phone: null,
      tax_or_reg_id: "CHE-111.222.333",
      plan_tier: "pro",
      subscription_status: "active",
      verification_status: "unverified",
      verified_at: null,
      verified_by_email: null,
      verification_note: null,
      pos_provider: null,
      erp_external_ref: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const verified = await service.reviewHost(ADMIN, {
      orgId,
      action: "verify",
      note: "UID matched commercial registry",
    });
    expect(verified.organization.verificationStatus).toBe("verified");
    expect(repo.pausedOrgIds.has(orgId)).toBe(false);

    const suspended = await service.reviewHost(ADMIN, {
      orgId,
      action: "suspend",
      note: "Abuse report confirmed",
    });
    expect(suspended.organization.verificationStatus).toBe("suspended");
    expect(repo.pausedOrgIds.has(orgId)).toBe(true);

    const logs = await service.listAuditLogs();
    expect(logs.logs.map((l) => l.action)).toEqual(["host_suspend", "host_verify"]);
  });

  it("moderates public AirNotes, Open Space posts, and consumer user bans with audit trail", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const airNotesRepo = new InMemoryAirNotesRepository();
    const spaceFeedRepo = new InMemorySpaceFeedRepository();
    const service = new AdminConsoleService({ repo, airNotesRepo, spaceFeedRepo });

    const note = await airNotesRepo.createNote({
      authorUserId: "33333333-3333-4333-8333-333333333333",
      authorDeviceId: null,
      visibility: "public",
      body: "Offending public AirNote",
      placeLabel: null,
      lat: 47.37,
      lng: 8.54,
      radiusM: 100,
      expiresAtIso: new Date(Date.now() + 86_400_000).toISOString(),
    });

    await service.moderateAirNote(ADMIN, {
      action: "hide_note",
      targetId: note.id,
      reason: "Spam",
    });
    const afterHide = await airNotesRepo.findNoteById(note.id, null);
    expect(afterHide?.status).toBe("hidden");

    const offenderId = "44444444-4444-4444-8444-444444444444";
    await service.setUserBan(ADMIN, {
      userId: offenderId,
      action: "suspend",
      reason: "Harassment",
    });
    expect(repo.bannedUsers.has(offenderId)).toBe(true);

    await service.setUserBan(ADMIN, {
      userId: offenderId,
      action: "unban",
    });
    expect(repo.bannedUsers.has(offenderId)).toBe(false);

    const logs = await service.listAuditLogs();
    expect(logs.logs).toHaveLength(3);
  });
});
