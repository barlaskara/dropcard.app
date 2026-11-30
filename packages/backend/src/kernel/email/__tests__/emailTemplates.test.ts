import { describe, expect, it } from "vitest";
import {
  renderAccountDeletedEmail,
  renderEnforcementNoticeEmail,
  renderOtpLoginEmail,
  renderPasskeyChangedEmail,
  renderWelcomeEmail,
} from "../emailTemplates";

describe("emailTemplates", () => {
  it("renders OTP email with code, expiry, and plain-text fallback", () => {
    const res = renderOtpLoginEmail({ code: "482910", expiresMinutes: 10 });
    expect(res.subject).toContain("482910");
    expect(res.html).toContain("482910");
    expect(res.html).toContain("10 minutes");
    expect(res.text).toContain("482910");
    expect(res.text).toContain("dropnote.ch");
  });

  it("renders welcome and account deletion templates cleanly", () => {
    const welcome = renderWelcomeEmail({ appUrl: "https://dropnote.ch" });
    expect(welcome.subject).toContain("DropNote");
    expect(welcome.html).toContain("1-Tap Passkey");
    expect(welcome.text).toContain("https://dropnote.ch/about");

    const deleted = renderAccountDeletedEmail({ timestampIso: "2026-11-30T10:00:00.000Z" });
    expect(deleted.subject).toContain("deleted");
    expect(deleted.html).toContain("2026-11-30T10:00:00.000Z");
    expect(deleted.text).toContain("6 months");
  });

  it("escapes untrusted HTML inside passkey name and enforcement reason", () => {
    const pk = renderPasskeyChangedEmail({
      action: "added",
      passkeyName: `<script>alert("xss")</script>`,
      timestampIso: "2026-11-30T10:00:00.000Z",
    });
    expect(pk.html).not.toContain("<script>");
    expect(pk.html).toContain("&lt;script&gt;");

    const enf = renderEnforcementNoticeEmail({
      reason: `<img src=x onerror=alert(1)>`,
    });
    expect(enf.html).not.toContain("<img");
    expect(enf.html).toContain("&lt;img");
  });
});
