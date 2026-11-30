import { describe, expect, it } from "vitest";
import { normalizeAndValidateTrustedEmail, TRUSTED_EMAIL_DOMAINS } from "../auth/emailPolicy";

describe("emailPolicy: normalizeAndValidateTrustedEmail", () => {
  it("normalizes Gmail dots, +aliases, and googlemail.com into one canonical inbox", () => {
    const a = normalizeAndValidateTrustedEmail("John.Doe+99@gmail.com");
    const b = normalizeAndValidateTrustedEmail("johndoe@googlemail.com");
    const c = normalizeAndValidateTrustedEmail("  j.o.h.n.d.o.e+bot@GOOGLEMAIL.COM ");

    expect(a).toEqual({
      ok: true,
      canonicalEmail: "johndoe@gmail.com",
      domain: "gmail.com",
      hadAliasStripped: true,
    });
    expect(b).toEqual({
      ok: true,
      canonicalEmail: "johndoe@gmail.com",
      domain: "gmail.com",
      hadAliasStripped: true,
    });
    expect(c).toEqual({
      ok: true,
      canonicalEmail: "johndoe@gmail.com",
      domain: "gmail.com",
      hadAliasStripped: true,
    });
  });

  it("strips +tags across non-Gmail trusted providers while preserving significant dots", () => {
    const proton = normalizeAndValidateTrustedEmail("Alice.Smith+dropnote@proton.me");
    expect(proton).toEqual({
      ok: true,
      canonicalEmail: "alice.smith@proton.me",
      domain: "proton.me",
      hadAliasStripped: true,
    });

    const bluewin = normalizeAndValidateTrustedEmail("max.muster+test@bluewin.ch");
    expect(bluewin).toEqual({
      ok: true,
      canonicalEmail: "max.muster@bluewin.ch",
      domain: "bluewin.ch",
      hadAliasStripped: true,
    });

    const gmx = normalizeAndValidateTrustedEmail("hans.mueller@gmx.at");
    expect(gmx).toEqual({
      ok: true,
      canonicalEmail: "hans.mueller@gmx.at",
      domain: "gmx.at",
      hadAliasStripped: false,
    });
  });

  it("rejects disposable, custom, and unlisted domains", () => {
    for (const bad of [
      "bot@10minutemail.com",
      "user@tempmail.org",
      "user@mailinator.com",
      "user@custom-company-domain.ch",
      "user@gmail.com.evil.com",
    ]) {
      const res = normalizeAndValidateTrustedEmail(bad);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("UNTRUSTED_DOMAIN");
      }
    }
  });

  it("rejects malformed emails and non-ASCII local-part homographs", () => {
    for (const malformed of [
      "",
      "not-an-email",
      "+onlytag@gmail.com",
      "jöhn@gmail.com",
      "user..name@gmx.de",
      "a@b@gmail.com",
    ]) {
      const res = normalizeAndValidateTrustedEmail(malformed);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("INVALID_EMAIL");
      }
    }
  });

  it("includes all core DACH and international providers in TRUSTED_EMAIL_DOMAINS", () => {
    expect(TRUSTED_EMAIL_DOMAINS).toContain("gmail.com");
    expect(TRUSTED_EMAIL_DOMAINS).toContain("bluewin.ch");
    expect(TRUSTED_EMAIL_DOMAINS).toContain("hispeed.ch");
    expect(TRUSTED_EMAIL_DOMAINS).toContain("sunrise.ch");
    expect(TRUSTED_EMAIL_DOMAINS).toContain("outlook.ch");
    expect(TRUSTED_EMAIL_DOMAINS).toContain("pm.me");
  });
});
