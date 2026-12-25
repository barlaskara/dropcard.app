import { describe, expect, it, vi } from "vitest";
import { DynamicEmailSender } from "../DynamicEmailSender";

describe("DynamicEmailSender", () => {
  it("reuses adapter when fingerprint is unchanged and hot-swaps when config changes", async () => {
    let fingerprint = "fp-1";
    let provider = "console";
    const resolveConfig = vi.fn(async () => ({
      config: {
        provider,
        smtpHost: provider === "smtp" ? "smtp.example.com" : "",
        smtpPort: 587,
        emailFrom: "DropNote <info@dropnote.ch>",
      },
      fingerprint,
    }));

    const sender = new DynamicEmailSender({
      fallbackConfig: { provider: "console" },
      resolveConfig,
    });

    expect(sender.providerName).toBe("console");

    await sender.send({
      to: "user@example.com",
      subject: "Test 1",
      text: "Hello",
      html: "<p>Hello</p>",
    });
    expect(sender.providerName).toBe("console");

    fingerprint = "fp-2";
    provider = "smtp";
    // Verify switching provider triggers rebuild to nodemailer-smtp
    await sender.send({
      to: "user@example.com",
      subject: "Test 2",
      text: "Hello",
      html: "<p>Hello</p>",
    }).catch(() => {
      // Expected: no real SMTP server at smtp.example.com
    });
    expect(sender.providerName).toBe("nodemailer-smtp");
    expect(resolveConfig).toHaveBeenCalledTimes(2);
  });

  it("falls back safely to cached adapter if config resolver throws", async () => {
    const sender = new DynamicEmailSender({
      fallbackConfig: { provider: "console" },
      resolveConfig: async () => {
        throw new Error("db timeout");
      },
    });

    const res = await sender.send({
      to: "user@example.com",
      subject: "OTP",
      text: "123456",
      html: "<p>123456</p>",
    });
    expect(sender.providerName).toBe("console");
    expect(res && typeof res === "object" && res.messageId).toBeTruthy();
  });
});
