import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { bearer, captcha, emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import type { Pool } from "pg";
import { normalizeAndValidateBusinessEmail } from "@dropnote/contracts";
import {
  renderOtpLoginEmail,
  resolveManagedEmailTemplate,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import {
  buildAbuseIdentifiers,
  checkCallerAbuseStatus,
  recordDisposableEmailAttempt,
} from "../domain/AuthAbusePolicy";
import { computeEmailHmac } from "../domain/EmailHmac";
import {
  buildDefaultPasskeyNickname,
  validatePasskeyNickname,
} from "../domain/passkeyLabel";

export interface HostPortalAuthConfig {
  pool: Pool;
  emailSender: EmailSenderPort;
  emailTemplateStore?: EmailTemplateOverrideProvider;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  rpID: string;
  webauthnOrigins: string[];
  emailHmacPepper: string;
  isProduction?: boolean;
  trustProxy?: boolean;
  captcha?: {
    enabled: boolean;
    provider: "turnstile" | "hcaptcha";
    secretKey: string;
    expectedAction?: string;
    allowedHostnames?: string[];
  };
}

const HOST_EMAIL_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/email-otp/verify-email",
  "/email-otp/check-verification-otp",
  "/sign-up/email",
  "/sign-in/email",
]);

async function isHostEmailOrUserBanned(
  pool: Pool,
  emailHmac: string,
): Promise<boolean> {
  const banTableRes = await pool.query(
    `SELECT 1 FROM public.banned_email_hashes
     WHERE email_hmac = $1 AND (expires_at IS NULL OR expires_at > now())
     LIMIT 1`,
    [emailHmac],
  );
  if ((banTableRes.rowCount ?? 0) > 0) return true;

  const userRes = await pool.query(
    `SELECT 1 FROM public.host_users
     WHERE email_hmac = $1 AND banned_at IS NOT NULL
     LIMIT 1`,
    [emailHmac],
  );
  return (userRes.rowCount ?? 0) > 0;
}

async function isHostUserIdBanned(pool: Pool, hostUserId: string): Promise<boolean> {
  const res = await pool.query(
    `SELECT 1 FROM public.host_users
     WHERE id = $1 AND banned_at IS NOT NULL
     LIMIT 1`,
    [hostUserId],
  );
  return (res.rowCount ?? 0) > 0;
}

export function createHostPortalAuth(config: HostPortalAuthConfig) {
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
    isProduction = false,
    trustProxy = isProduction,
    captcha: captchaConfig,
  } = config;

  const plugins = [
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
          subject: `DropNote Host Portal · ${rendered.subject}`,
          html: rendered.html,
          text: rendered.text,
          category: "otp",
        });
      },
    }),
    passkey({
      rpID,
      rpName: "DropNote Host Portal",
      origin: webauthnOrigins,
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "preferred",
      },
      registration: {
        afterVerification: async ({ ctx, verification, user, clientData }) => {
          const info = verification.registrationInfo;
          const sessionEmail =
            (ctx.context.session?.user as { email?: string | null } | undefined)?.email ??
            (user.name?.includes("@") ? user.name : null);
          const name = buildDefaultPasskeyNickname({
            aaguid: info?.aaguid,
            backedUp: info?.credentialBackedUp,
            deviceType: info?.credentialDeviceType,
            transports: clientData.response.transports,
            headers: ctx.headers ?? ctx.request?.headers,
            email: sessionEmail,
          });
          return { name };
        },
      },
      schema: {
        passkey: {
          modelName: "host_passkeys",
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
    ...(captchaConfig?.enabled && captchaConfig.secretKey
      ? [
          captcha(
            captchaConfig.provider === "hcaptcha"
              ? {
                  provider: "hcaptcha",
                  secretKey: captchaConfig.secretKey,
                  endpoints: ["/email-otp/send-verification-otp", "/sign-up/email"],
                }
              : {
                  provider: "cloudflare-turnstile",
                  secretKey: captchaConfig.secretKey,
                  endpoints: ["/email-otp/send-verification-otp", "/sign-up/email"],
                  expectedAction: captchaConfig.expectedAction,
                  allowedHostnames: captchaConfig.allowedHostnames,
                },
          ),
        ]
      : []),
  ];

  return betterAuth({
    appName: "DropNote Host Portal",
    baseURL,
    basePath: "/api/host-auth",
    secret,
    trustedOrigins,
    database: pool,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    advanced: {
      cookiePrefix: "dn-host",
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
      modelName: "host_users",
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
        emailDomain: {
          type: "string",
          required: false,
          input: false,
          fieldName: "email_domain",
        },
        bannedAt: {
          type: "date",
          required: false,
          input: false,
          fieldName: "banned_at",
        },
        banReason: {
          type: "string",
          required: false,
          input: false,
          fieldName: "ban_reason",
        },
      },
    },
    session: {
      modelName: "host_sessions",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        userId: "user_id",
      },
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 12,
      cookieCache: {
        enabled: true,
        maxAge: 120,
        strategy: "compact",
      },
    },
    account: {
      modelName: "host_accounts",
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
      modelName: "host_verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    plugins,
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/passkey/update-passkey") {
          const body = ctx.body as Record<string, unknown> | undefined;
          const check = validatePasskeyNickname(body?.name);
          if (!check.ok) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_PASSKEY_NAME",
              message: check.message,
            });
          }
          return {
            context: {
              body: {
                ...body,
                name: check.name,
              },
            },
          };
        }
        if (!ctx.path || !HOST_EMAIL_PATHS.has(ctx.path)) {
          return;
        }
        const abuseIds = buildAbuseIdentifiers(
          ctx.headers ?? ctx.request?.headers,
          emailHmacPepper,
          trustProxy,
        );
        const abuseStatus = await checkCallerAbuseStatus(pool, abuseIds);
        if (abuseStatus === "device_blocked") {
          throw new APIError("FORBIDDEN", {
            code: "AUTH_ACCESS_BLOCKED",
            message: "Access blocked. Further authentication requests from this device are not permitted.",
          });
        }
        if (abuseStatus === "ip_cooldown") {
          throw new APIError("TOO_MANY_REQUESTS", {
            code: "AUTH_RATE_LIMITED",
            message: "Too many invalid sign-in attempts from this network. Please try again in 15 minutes.",
          });
        }

        const body = ctx.body as Record<string, unknown> | undefined;
        const rawEmail = typeof body?.email === "string" ? body.email : "";
        const validation = normalizeAndValidateBusinessEmail(rawEmail);
        if (!validation.ok) {
          if (validation.code === "DISPOSABLE_DOMAIN") {
            await recordDisposableEmailAttempt(pool, abuseIds);
            throw new APIError("FORBIDDEN", {
              code: "DISPOSABLE_EMAIL_BLOCKED",
              message: validation.message,
            });
          }
          throw new APIError("BAD_REQUEST", {
            code: validation.code,
            message: validation.message,
          });
        }

        const emailHmac = computeEmailHmac(validation.canonicalEmail, emailHmacPepper);
        if (await isHostEmailOrUserBanned(pool, emailHmac)) {
          throw new APIError("FORBIDDEN", {
            code: "ACCOUNT_SUSPENDED",
            message: "This email address is not eligible for DropNote Host Portal.",
          });
        }

        return {
          context: {
            body: {
              ...body,
              email: validation.canonicalEmail,
            },
          },
        };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const validation = normalizeAndValidateBusinessEmail(user.email);
            if (!validation.ok) {
              throw new APIError(
                validation.code === "DISPOSABLE_DOMAIN" ? "FORBIDDEN" : "BAD_REQUEST",
                {
                  code:
                    validation.code === "DISPOSABLE_DOMAIN"
                      ? "DISPOSABLE_EMAIL_BLOCKED"
                      : validation.code,
                  message: validation.message,
                },
              );
            }
            const emailHmac = computeEmailHmac(validation.canonicalEmail, emailHmacPepper);
            if (await isHostEmailOrUserBanned(pool, emailHmac)) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message: "This email address is not eligible for DropNote Host Portal.",
              });
            }
            return {
              data: {
                ...user,
                email: validation.canonicalEmail,
                emailHmac,
                emailDomain: validation.domain,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            if (await isHostUserIdBanned(pool, session.userId)) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message: "This host account has been suspended.",
              });
            }
          },
        },
      },
    },
  });
}

export type DropNoteHostAuth = ReturnType<typeof createHostPortalAuth>;
