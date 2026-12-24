import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { bearer, emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import type { Pool } from "pg";
import { normalizeAndValidateBusinessEmail } from "@dropnote/contracts";
import {
  renderOtpLoginEmail,
  resolveManagedEmailTemplate,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import { buildNormalizedAdminEmailSet } from "../domain/AuthAbusePolicy";
import { computeEmailHmac } from "../domain/EmailHmac";

export interface ConsoleAdminAuthConfig {
  pool: Pool;
  emailSender: EmailSenderPort;
  emailTemplateStore?: EmailTemplateOverrideProvider;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  rpID: string;
  webauthnOrigins: string[];
  emailHmacPepper: string;
  adminEmails: string[];
  isProduction?: boolean;
}

const CONSOLE_EMAIL_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/email-otp/verify-email",
  "/email-otp/check-verification-otp",
]);

function assertAllowlistedAdmin(
  rawEmail: string,
  normalizedAdminEmails: ReadonlySet<string>,
): string {
  if (normalizedAdminEmails.size === 0) {
    throw new APIError("FORBIDDEN", {
      code: "ADMIN_ACCESS_DENIED",
      message: "No console admin emails configured. Set DROPNOTE_ADMIN_EMAILS in .env and restart the server.",
    });
  }
  const check = normalizeAndValidateBusinessEmail(rawEmail);
  if (!check.ok) {
    throw new APIError("BAD_REQUEST", {
      code: check.code,
      message: check.message,
    });
  }
  if (!normalizedAdminEmails.has(check.canonicalEmail)) {
    throw new APIError("FORBIDDEN", {
      code: "ADMIN_ACCESS_DENIED",
      message: "This email is not authorized to access DropNote Admin Console.",
    });
  }
  return check.canonicalEmail;
}

export function createConsoleAdminAuth(config: ConsoleAdminAuthConfig) {
  const {
    pool,
    emailSender,
    emailTemplateStore,
    secret,
    baseURL,
    trustedOrigins,
    rpID,
    webauthnOrigins,
    emailHmacPepper,
    adminEmails,
    isProduction = false,
  } = config;

  const normalizedAdminEmails = buildNormalizedAdminEmailSet(adminEmails);

  return betterAuth({
    appName: "DropNote Admin Console",
    baseURL,
    basePath: "/api/console-auth",
    secret,
    trustedOrigins,
    database: pool,
    emailAndPassword: {
      enabled: false,
    },
    advanced: {
      cookiePrefix: "dn-console",
      database: {
        generateId: "uuid",
      },
      useSecureCookies: baseURL.startsWith("https://"),
    },
    rateLimit: {
      enabled: isProduction,
      window: 60,
      max: 100,
      storage: "database",
      modelName: "auth_rate_limits",
      fields: {
        lastRequest: "last_request",
      },
    },
    user: {
      modelName: "console_users",
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      additionalFields: {
        emailHmac: {
          type: "string",
          required: false,
          input: false,
          fieldName: "email_hmac",
        },
        bannedAt: {
          type: "date",
          required: false,
          input: false,
          fieldName: "banned_at",
        },
      },
    },
    session: {
      modelName: "console_sessions",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        userId: "user_id",
      },
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60 * 2,
    },
    account: {
      modelName: "console_accounts",
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "console_verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        rateLimit: {
          window: 60,
          max: 5,
        },
        async sendVerificationOTP({ email, otp }) {
          const rendered = await resolveManagedEmailTemplate({
            key: "otp_login",
            variables: { code: otp.trim(), expiresMinutes: "10", appUrl: baseURL },
            templateStore: emailTemplateStore,
            fallback: () =>
              renderOtpLoginEmail({
                code: otp,
                expiresMinutes: 10,
                appUrl: baseURL,
              }),
          });
          await emailSender.send({
            to: email,
            subject: `DropNote Console · ${rendered.subject}`,
            html: rendered.html,
            text: rendered.text,
            category: "otp",
          });
        },
      }),
      passkey({
        rpID,
        rpName: "DropNote Admin Console",
        origin: webauthnOrigins,
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
        schema: {
          passkey: {
            modelName: "console_passkeys",
            fields: {
              publicKey: "public_key",
              userId: "user_id",
              credentialID: "credential_id",
              deviceType: "device_type",
              backedUp: "backed_up",
              createdAt: "created_at",
            },
          },
        },
      }),
      bearer(),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!ctx.path || !CONSOLE_EMAIL_PATHS.has(ctx.path)) {
          return;
        }
        const body = ctx.body as Record<string, unknown> | undefined;
        const rawEmail = typeof body?.email === "string" ? body.email : "";
        const canonical = assertAllowlistedAdmin(rawEmail, normalizedAdminEmails);
        return {
          context: {
            body: {
              ...body,
              email: canonical,
            },
          },
        };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const canonical = assertAllowlistedAdmin(user.email, normalizedAdminEmails);
            return {
              data: {
                ...user,
                email: canonical,
                emailHmac: computeEmailHmac(canonical, emailHmacPepper),
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const res = await pool.query(
              `SELECT email, banned_at FROM public.console_users WHERE id = $1 LIMIT 1`,
              [session.userId],
            );
            const row = res.rows[0] as
              | { email?: string | null; banned_at?: string | Date | null }
              | undefined;
            if (!row?.email || row.banned_at != null) {
              throw new APIError("FORBIDDEN", {
                code: "ADMIN_ACCESS_DENIED",
                message: "Console access denied.",
              });
            }
            assertAllowlistedAdmin(row.email, normalizedAdminEmails);
          },
        },
      },
    },
  });
}

export type DropNoteConsoleAuth = ReturnType<typeof createConsoleAdminAuth>;
