import { describe, expect, it } from "vitest";
import {
  renderAccountDeletedEmail,
  renderAdminNoticeEmail,
  renderEnforcementNoticeEmail,
  renderOtpLoginEmail,
  renderPasskeyChangedEmail,
  renderUnreadReminderEmail,
  renderWelcomeEmail,
} from "../emailTemplates";
import {
  EMAIL_TEMPLATE_SPECS,
  renderManagedEmailTemplate,
  resolveManagedEmailTemplate,
  validateEmailTemplateFields,
} from "../templateOverrides";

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

  it("renders peer-blind unread reminder digest with unsubscribe link and no body leaks", () => {
    const res = renderUnreadReminderEmail({
      unreadChatCount: 2,
      pendingRequestCount: 1,
      appUrl: "https://dropnote.ch",
      unsubscribeUrl: "https://dropnote.ch/api/email/unsubscribe?token=abc.def",
    });
    expect(res.subject).toContain("2 unread chats and 1 pending request");
    expect(res.html).toContain("https://dropnote.ch/chats");
    expect(res.html).toContain("https://dropnote.ch/api/email/unsubscribe?token=abc.def");
    expect(res.text).toContain("never included in emails");
  });

  it("escapes HTML safely in renderAdminNoticeEmail", () => {
    const res = renderAdminNoticeEmail({
      subject: "Follow-up",
      heading: "Hello Host",
      message: `First line <script>bad()</script>\n\nSecond paragraph`,
      appUrl: "https://dropnote.ch",
    });
    expect(res.subject).toBe("Follow-up");
    expect(res.html).not.toContain("<script>");
    expect(res.html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(res.html).toContain("Second paragraph");
  });

  it("validates required, allowed, and forbidden placeholders across managed templates", () => {
    expect(
      validateEmailTemplateFields("otp_login", EMAIL_TEMPLATE_SPECS.otp_login.defaults),
    ).toEqual({ ok: true });

    const missingCode = validateEmailTemplateFields("otp_login", {
      ...EMAIL_TEMPLATE_SPECS.otp_login.defaults,
      subject: "Your login code",
      bodyText: "Enter your code now.",
    });
    expect(missingCode.ok).toBe(false);

    const unknownToken = validateEmailTemplateFields("welcome", {
      ...EMAIL_TEMPLATE_SPECS.welcome.defaults,
      bodyText: "Hello {{firstName}}!",
    });
    expect(unknownToken.ok).toBe(false);

    const forbiddenBody = validateEmailTemplateFields("unread_reminder", {
      ...EMAIL_TEMPLATE_SPECS.unread_reminder.defaults,
      bodyText: "Message: {{messageBody}} — {{unsubscribeUrl}}",
    });
    expect(forbiddenBody.ok).toBe(false);
    if (!forbiddenBody.ok) {
      expect(forbiddenBody.message).toMatch(/peer-blind/i);
    }

    const forbiddenSender = validateEmailTemplateFields("unread_reminder", {
      ...EMAIL_TEMPLATE_SPECS.unread_reminder.defaults,
      bodyText: "From {{senderName}} — {{summaryPhrase}} {{unsubscribeUrl}}",
    });
    expect(forbiddenSender.ok).toBe(false);
  });

  it("renders managed overrides with escaped HTML, OTP code card, and unread CTA, and falls back on DB error", async () => {
    const otp = renderManagedEmailTemplate(
      "otp_login",
      {
        subject: "Code {{code}}",
        eyebrow: "Auth",
        heading: "Sign in",
        bodyText: "Your code is {{code}} <script>x()</script>",
        footerNote: null,
      },
      { code: "654321", appUrl: "https://dropnote.ch" },
    );
    expect(otp.subject).toBe("Code 654321");
    expect(otp.html).toContain("654321");
    expect(otp.html).not.toContain("<script>");

    const reminder = renderManagedEmailTemplate(
      "unread_reminder",
      EMAIL_TEMPLATE_SPECS.unread_reminder.defaults,
      EMAIL_TEMPLATE_SPECS.unread_reminder.sampleVariables,
    );
    expect(reminder.html).toContain("Open DropNote Inbox");
    expect(reminder.html).toContain("https://dropnote.ch/chats");
    expect(reminder.html).toContain("Unsubscribe in one click");

    const fallback = renderOtpLoginEmail({ code: "112233", expiresMinutes: 10 });
    const fromBrokenStore = await resolveManagedEmailTemplate({
      key: "otp_login",
      variables: { code: "112233", expiresMinutes: "10", appUrl: "https://dropnote.ch" },
      templateStore: {
        async getOverride() {
          throw new Error("DB down");
        },
      },
      fallback: () => fallback,
    });
    expect(fromBrokenStore).toEqual(fallback);
  });

  it("renders welcome bullets, enforcement red callout, and passkey timestamp code with escaping", () => {
    const welcome = renderManagedEmailTemplate(
      "welcome",
      {
        ...EMAIL_TEMPLATE_SPECS.welcome.defaults,
        bodyText: `${EMAIL_TEMPLATE_SPECS.welcome.defaults.bodyText}\n\n- Safety: <script>alert(1)</script>`,
      },
      EMAIL_TEMPLATE_SPECS.welcome.sampleVariables,
    );
    expect(welcome.html).toContain("<ul");
    expect(welcome.html).toContain("<li");
    expect(welcome.html).toContain("<strong>1-Tap Passkey:</strong>");
    expect(welcome.html).not.toContain("<script>");
    expect(welcome.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    const enforcement = renderManagedEmailTemplate(
      "enforcement_notice",
      EMAIL_TEMPLATE_SPECS.enforcement_notice.defaults,
      {
        reason: "Abuse <img onerror=1>",
        appealEmail: "appeals@dropnote.ch",
        appUrl: "https://dropnote.ch",
      },
    );
    expect(enforcement.html).toContain("#fef2f2");
    expect(enforcement.html).toContain("#991b1b");
    expect(enforcement.html).toContain("&lt;img onerror=1&gt;");
    expect(enforcement.html).not.toContain("<img");
    expect(enforcement.html).toContain("appeals@dropnote.ch");

    const passkey = renderManagedEmailTemplate(
      "passkey_changed",
      EMAIL_TEMPLATE_SPECS.passkey_changed.defaults,
      {
        action: "added",
        passkeyName: "YubiKey 5C <tag>",
        timestampIso: "2026-12-25T12:00:00.000Z",
        appUrl: "https://dropnote.ch",
      },
    );
    expect(passkey.html).toContain("<code");
    expect(passkey.html).toContain("2026-12-25T12:00:00.000Z</code>");
    expect(passkey.html).toContain("&lt;tag&gt;");
    expect(passkey.html).not.toContain("<tag>");
  });
});
