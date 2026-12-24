import { describe, expect, it } from "vitest";
import { resolveAuditBcc } from "../NodemailerEmailAdapter";
import { resolveSmtpTlsOptions } from "../createEmailSenderFromEnv";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "../unsubscribeToken";

describe("resolveSmtpTlsOptions", () => {
  it("forces STARTTLS (secure=false, requireTLS=true) on port 587 regardless of SMTP_SECURE", () => {
    expect(resolveSmtpTlsOptions(587, true)).toEqual({ secure: false, requireTLS: true });
    expect(resolveSmtpTlsOptions(587, false)).toEqual({ secure: false, requireTLS: true });
  });

  it("forces implicit TLS (secure=true, requireTLS=false) on port 465 regardless of SMTP_SECURE", () => {
    expect(resolveSmtpTlsOptions(465, true)).toEqual({ secure: true, requireTLS: false });
    expect(resolveSmtpTlsOptions(465, false)).toEqual({ secure: true, requireTLS: false });
  });

  it("respects explicit smtpSecure for non-standard ports", () => {
    expect(resolveSmtpTlsOptions(2525, true)).toEqual({ secure: true, requireTLS: false });
    expect(resolveSmtpTlsOptions(2525, undefined)).toEqual({ secure: false, requireTLS: false });
  });
});

describe("resolveAuditBcc", () => {
  it("never BCCs login OTP emails or messages marked skipAuditBcc", () => {
    expect(resolveAuditBcc("archive@dropnote.ch", { category: "otp" })).toBeUndefined();
    expect(
      resolveAuditBcc("archive@dropnote.ch", { category: "admin_manual", skipAuditBcc: true }),
    ).toBeUndefined();
    expect(resolveAuditBcc("   ", { category: "admin_manual" })).toBeUndefined();
  });

  it("applies audit BCC to non-OTP operational emails", () => {
    expect(resolveAuditBcc("archive@dropnote.ch", { category: "admin_manual" })).toBe(
      "archive@dropnote.ch",
    );
    expect(resolveAuditBcc("archive@dropnote.ch", { category: "unread_reminder" })).toBe(
      "archive@dropnote.ch",
    );
    expect(resolveAuditBcc("archive@dropnote.ch", { category: "enforcement" })).toBe(
      "archive@dropnote.ch",
    );
  });
});

describe("unsubscribeToken", () => {
  const secret = "test-secret-pepper-value-123456";
  const userId = "11111111-2222-4333-8444-555555555555";

  it("signs and verifies a valid user unsubscribe token", () => {
    const token = signUnsubscribeToken(userId, secret);
    expect(verifyUnsubscribeToken(token, secret)).toBe(userId);
  });

  it("rejects tampered tokens or wrong secrets", () => {
    const token = signUnsubscribeToken(userId, secret);
    expect(verifyUnsubscribeToken(token, "wrong-secret-value-123456789")).toBeNull();
    expect(verifyUnsubscribeToken(`${token}x`, secret)).toBeNull();
    expect(verifyUnsubscribeToken("not-a-valid-token", secret)).toBeNull();
  });
});
