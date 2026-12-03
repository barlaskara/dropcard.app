import { describe, expect, it } from "vitest";
import {
  isDisposableEmailDomain,
  normalizeAndValidateBusinessEmail,
  normalizeAndValidateTrustedEmail,
  TRUSTED_EMAIL_DOMAINS,
} from "../auth/emailPolicy";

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

  it("rejects disposable, custom, and unlisted domains with clear guidance", () => {
    for (const orgEmail of [
      "student@ethz.ch",
      "prof@uni-zurich.edu",
      "user@custom-company-domain.ch",
      "user@gmail.com.evil.com",
    ]) {
      const res = normalizeAndValidateTrustedEmail(orgEmail);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("UNTRUSTED_DOMAIN");
        expect(res.message).toContain("private personal email");
        expect(res.message).toContain("organization");
      }
    }

    for (const disposable of [
      "bot@10minutemail.com",
      "user@tempmail.org",
      "user@mailinator.com",
      "x@yopmail.com",
    ]) {
      const res = normalizeAndValidateTrustedEmail(disposable);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("DISPOSABLE_DOMAIN");
        expect(res.message).toContain("blocked");
        const lower = res.message.toLowerCase();
        for (const provider of ["gmail", "icloud", "outlook", "proton", "gmx", "web.de", "bluewin"]) {
          expect(lower).not.toContain(provider);
        }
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
      "alice@invalid",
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

  it("rejects trailing, leading, or consecutive dots revealed after +tag stripping", () => {
    for (const malformed of [
      "user.+tag@outlook.com",
      "user.+tag@gmail.com",
      "user..+tag@gmail.com",
      "user..name+tag@proton.me",
      ".user+tag@bluewin.ch",
    ]) {
      const res = normalizeAndValidateTrustedEmail(malformed);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("INVALID_EMAIL");
      }
    }
  });
});

describe("emailPolicy: isDisposableEmailDomain & normalizeAndValidateBusinessEmail", () => {
  it("blocks disposable domains without substring false positives on legitimate business domains", () => {
    for (const bad of [
      "mailinator.com",
      "sub.mailinator.net",
      "tempmail.org",
      "yopmail.fr",
      "10minutemail.com",
      "throwawaymail.io",
    ]) {
      expect(isDisposableEmailDomain(bad)).toBe(true);
    }

    for (const legit of [
      "templebar.ch",
      "dropcoffee.ch",
      "airmailcafe.ch",
      "tempest-studio.ch",
      "dropnote.ch",
    ]) {
      expect(isDisposableEmailDomain(legit)).toBe(false);
    }
  });

  it("validates custom business and operator domains while rejecting disposables", () => {
    expect(normalizeAndValidateBusinessEmail("owner@templebar.ch")).toEqual({
      ok: true,
      canonicalEmail: "owner@templebar.ch",
      domain: "templebar.ch",
      hadAliasStripped: false,
    });
    expect(normalizeAndValidateBusinessEmail("admin@dropnote.ch")).toEqual({
      ok: true,
      canonicalEmail: "admin@dropnote.ch",
      domain: "dropnote.ch",
      hadAliasStripped: false,
    });
    expect(normalizeAndValidateBusinessEmail("Founder+test@dropcoffee.ch")).toEqual({
      ok: true,
      canonicalEmail: "founder@dropcoffee.ch",
      domain: "dropcoffee.ch",
      hadAliasStripped: true,
    });
    expect(normalizeAndValidateBusinessEmail("John.Doe+ops@googlemail.com")).toEqual({
      ok: true,
      canonicalEmail: "johndoe@gmail.com",
      domain: "gmail.com",
      hadAliasStripped: true,
    });

    const bad = normalizeAndValidateBusinessEmail("bot@mailinator.com");
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.code).toBe("DISPOSABLE_DOMAIN");
    }

    const badDot = normalizeAndValidateBusinessEmail("owner.+tag@templebar.ch");
    expect(badDot.ok).toBe(false);
    if (!badDot.ok) {
      expect(badDot.code).toBe("INVALID_EMAIL");
    }
  });
});
