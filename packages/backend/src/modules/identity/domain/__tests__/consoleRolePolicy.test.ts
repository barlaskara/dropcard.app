import { describe, expect, it } from "vitest";
import { hasConsoleRole, resolveEffectiveConsoleRole } from "../consoleRolePolicy";

describe("consoleRolePolicy", () => {
  it("grants super_admin to emails in DROPNOTE_ADMIN_EMAILS", () => {
    expect(
      resolveEffectiveConsoleRole({
        email: "Admin@DropNote.ch",
        dbRole: "moderator",
        adminEmails: ["admin@dropnote.ch"],
        moderatorEmails: [],
      }),
    ).toBe("super_admin");
  });

  it("immediately revokes stale DB super_admin rows removed from DROPNOTE_ADMIN_EMAILS", () => {
    expect(
      resolveEffectiveConsoleRole({
        email: "former-admin@dropnote.ch",
        dbRole: "super_admin",
        adminEmails: ["current@dropnote.ch"],
        moderatorEmails: [],
      }),
    ).toBeNull();
  });

  it("grants moderator via DROPNOTE_MODERATOR_EMAILS or persisted DB moderator role", () => {
    expect(
      resolveEffectiveConsoleRole({
        email: "mod@dropnote.ch",
        dbRole: null,
        adminEmails: ["root@dropnote.ch"],
        moderatorEmails: ["mod@dropnote.ch"],
      }),
    ).toBe("moderator");

    expect(
      resolveEffectiveConsoleRole({
        email: "db-mod@dropnote.ch",
        dbRole: "moderator",
        adminEmails: ["root@dropnote.ch"],
        moderatorEmails: [],
      }),
    ).toBe("moderator");
  });

  it("denies banned or invalid accounts unconditionally", () => {
    expect(
      resolveEffectiveConsoleRole({
        email: "root@dropnote.ch",
        dbRole: "super_admin",
        bannedAt: new Date().toISOString(),
        adminEmails: ["root@dropnote.ch"],
      }),
    ).toBeNull();

    expect(
      resolveEffectiveConsoleRole({
        email: "not-an-email",
        dbRole: "moderator",
        adminEmails: [],
      }),
    ).toBeNull();
  });

  it("enforces role hierarchy in hasConsoleRole", () => {
    expect(hasConsoleRole("super_admin", "super_admin")).toBe(true);
    expect(hasConsoleRole("super_admin", "moderator")).toBe(true);
    expect(hasConsoleRole("moderator", "moderator")).toBe(true);
    expect(hasConsoleRole("moderator", "super_admin")).toBe(false);
  });
});
