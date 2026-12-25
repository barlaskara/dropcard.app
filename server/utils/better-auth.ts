import { createHash } from "node:crypto";
import process from "node:process";
import {
  createConsoleAdminAuth,
  createDropNoteAuth,
  createHostPortalAuth,
  type DropNoteAuth,
  type DropNoteConsoleAuth,
  type DropNoteHostAuth,
} from "@dropnote/backend";
import { getDbPool } from "./db";
import { getEmailSender, getEmailTemplatesRepository } from "./email";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";

let _auth: DropNoteAuth | undefined;
let _hostAuth: DropNoteHostAuth | undefined;
let _consoleAuth: DropNoteConsoleAuth | undefined;

function deriveDeterministicSecret(label: string, fallbackMaterial: string): string {
  return createHash("sha256").update(`${label}:${fallbackMaterial}`).digest("hex");
}

function resolveAuthSecret(isProd: boolean): string {
  const explicit = process.env.BETTER_AUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  const fallbackSource = process.env.DEVICE_SESSION_SECRET?.trim();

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
      emailTemplateStore: getEmailTemplatesRepository(),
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

export function getHostPortalAuth(): DropNoteHostAuth {
  if (!_hostAuth) {
    const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
    const {
      isProduction,
      hostAuthUrl: baseURL,
      hostWebauthnRpId: rpID,
      hostWebauthnOrigins: webauthnOrigins,
    } = runtimeEnv;
    const trustedOrigins = Array.from(
      new Set([
        baseURL,
        ...webauthnOrigins,
        ...(!isProduction
          ? ["http://host.localhost:3000", "https://host.dropnote.test", "http://host.dropnote.test:3000"]
          : []),
      ]),
    );
    const secret = deriveDeterministicSecret("dropnote:host-portal:v1", resolveAuthSecret(isProduction));
    const emailHmacPepper = resolveEmailHmacPepper(resolveAuthSecret(isProduction));
    const captchaCfg = getCaptchaServerConfig();

    _hostAuth = createHostPortalAuth({
      pool: getDbPool(),
      emailSender: getEmailSender(),
      emailTemplateStore: getEmailTemplatesRepository(),
      secret,
      baseURL,
      trustedOrigins,
      rpID,
      webauthnOrigins,
      emailHmacPepper,
      isProduction,
      trustProxy: runtimeEnv.trustProxy,
      captcha: captchaCfg.enabled
        ? {
            enabled: true,
            provider: captchaCfg.provider,
            secretKey: captchaCfg.secretKey,
            allowedHostnames:
              captchaCfg.provider === "turnstile"
                ? runtimeEnv.hostTurnstileAllowedHostnames
                : undefined,
          }
        : undefined,
    });
  }

  return _hostAuth;
}

export function getConsoleAdminAuth(): DropNoteConsoleAuth {
  if (!_consoleAuth) {
    const runtimeEnv = resolveDropNoteRuntimeEnv(process.env);
    const {
      isProduction,
      consoleAuthUrl: baseURL,
      consoleWebauthnRpId: rpID,
      consoleWebauthnOrigins: webauthnOrigins,
    } = runtimeEnv;
    const trustedOrigins = Array.from(
      new Set([
        baseURL,
        ...webauthnOrigins,
        ...(!isProduction
          ? [
              "http://console.localhost:3000",
              "https://console.dropnote.test",
              "http://console.dropnote.test:3000",
            ]
          : []),
      ]),
    );
    const secret = deriveDeterministicSecret(
      "dropnote:console-admin:v1",
      resolveAuthSecret(isProduction),
    );
    const emailHmacPepper = resolveEmailHmacPepper(resolveAuthSecret(isProduction));

    _consoleAuth = createConsoleAdminAuth({
      pool: getDbPool(),
      emailSender: getEmailSender(),
      emailTemplateStore: getEmailTemplatesRepository(),
      secret,
      baseURL,
      trustedOrigins,
      rpID,
      webauthnOrigins,
      emailHmacPepper,
      adminEmails: runtimeEnv.adminEmails,
      moderatorEmails: runtimeEnv.moderatorEmails,
      onAuditEvent: async (audit) => {
        try {
          await getDbPool().query(
            `INSERT INTO public.admin_audit_logs (
               admin_user_id, admin_email, action, target_type, target_id, reason, metadata
             ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb)`,
            [
              audit.adminUserId,
              audit.adminEmail,
              audit.action,
              audit.targetType,
              audit.targetId,
              audit.reason,
              JSON.stringify(audit.metadata ?? {}),
            ],
          );
        } catch {
          // non-fatal: preserve auth availability if audit insert fails transiently
        }
      },
      isProduction,
    });
  }

  return _consoleAuth;
}
