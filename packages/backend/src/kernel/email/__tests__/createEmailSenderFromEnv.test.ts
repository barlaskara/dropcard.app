import { describe, expect, it } from "vitest";
import { resolveSmtpTlsOptions } from "../createEmailSenderFromEnv";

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
