import { createHash } from "node:crypto";
import process from "node:process";
import { createDropNoteAuth, type DropNoteAuth } from "@dropnote/backend";
import { getDbPool } from "./db";
import { getEmailSender } from "./email";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";

let _auth: DropNoteAuth | undefined;

function deriveDeterministicSecret(label: string, fallbackMaterial: string): string {
  return createHash("sha256").update(`${label}:${fallbackMaterial}`).digest("hex");
}

function resolveAuthSecret(isProd: boolean): string {
  const explicit = process.env.BETTER_AUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  const fallbackSource =
    process.env.DEVICE_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (fallbackSource && !fallbackSource.includes("placeholder")) {
    return deriveDeterministicSecret("dropnote:better-auth:v1", fallbackSource);
  }

  if (isProd) {
    throw new Error("BETTER_AUTH_SECRET must be configured in production.");
  }

  return "dropnote-dev-only-better-auth-secret-32chars";
}

function resolveEmailHmacPepper(authSecret: string): string {
  const explicit = process.env.EMAIL_HMAC_PEPPER?.trim();
  if (explicit) return explicit;
  return deriveDeterministicSecret("dropnote:email-hmac:v1", authSecret);
}

export function getCaptchaServerConfig(): {
  enabled: boolean;
  provider: "turnstile" | "hcaptcha";
  secretKey: string;
  siteKey: string | null;
} {
  const enabled = process.env.CAPTCHA_ENABLED?.trim().toLowerCase() === "true";
  const rawProvider = process.env.CAPTCHA_PROVIDER?.trim().toLowerCase();
  const provider: "turnstile" | "hcaptcha" =
    rawProvider === "hcaptcha" ? "hcaptcha" : "turnstile";

  const secretKey =
    provider === "hcaptcha"
      ? (process.env.HCAPTCHA_SECRET_KEY?.trim() ?? "")
      : (process.env.TURNSTILE_SECRET_KEY?.trim() || process.env.TURNSTILE_SECRET?.trim() || "");

  const siteKey =
    provider === "hcaptcha"
      ? (process.env.NUXT_PUBLIC_HCAPTCHA_SITE_KEY?.trim() ||
          process.env.HCAPTCHA_SITE_KEY?.trim() ||
          null)
      : (process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
          process.env.TURNSTILE_SITE_KEY?.trim() ||
          null);

  return {
    enabled: Boolean(enabled && secretKey && siteKey),
    provider,
    secretKey,
    siteKey,
  };
}

export function getDropNoteAuth(): DropNoteAuth {
  if (!_auth) {
    const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
    const { isProduction, betterAuthUrl: baseURL, webauthnRpId: rpID, webauthnOrigins } = runtimeEnv;
    const trustedOrigins = Array.from(new Set([baseURL, ...webauthnOrigins]));
    const secret = resolveAuthSecret(isProduction);
    const emailHmacPepper = resolveEmailHmacPepper(secret);
    const captchaCfg = getCaptchaServerConfig();

    _auth = createDropNoteAuth({
      pool: getDbPool(),
      emailSender: getEmailSender(),
      secret,
      baseURL,
      trustedOrigins,
      rpID,
      rpName: "DropNote",
      webauthnOrigins,
      emailHmacPepper,
      isProduction,
      trustProxy: runtimeEnv.trustProxy,
      adminEmails: runtimeEnv.adminEmails,
      captcha: captchaCfg.enabled
        ? {
            enabled: true,
            provider: captchaCfg.provider,
            secretKey: captchaCfg.secretKey,
            expectedAction: captchaCfg.provider === "turnstile" ? "email-otp-signin" : undefined,
            allowedHostnames:
              captchaCfg.provider === "turnstile" ? runtimeEnv.turnstileAllowedHostnames : undefined,
          }
        : undefined,
    });
  }

  return _auth;
}
