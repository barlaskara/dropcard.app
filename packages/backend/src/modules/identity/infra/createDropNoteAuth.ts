import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { bearer, captcha, emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import type { Pool } from "pg";
import {
  renderOtpLoginEmail,
  renderPasskeyChangedEmail,
  renderWelcomeEmail,
  resolveManagedEmailTemplate,
  type EmailSenderPort,
  type EmailTemplateOverrideProvider,
} from "../../../kernel/email";
import {
  buildAbuseIdentifiers,
  buildNormalizedAdminEmailSet,
  checkCallerAbuseStatus,
  evaluateAuthEmail,
  recordDisposableEmailAttempt,
} from "../domain/AuthAbusePolicy";
import { computeEmailHmac } from "../domain/EmailHmac";
import {
  buildDefaultPasskeyNickname,
  validatePasskeyNickname,
} from "../domain/passkeyLabel";

export interface DropNoteAuthConfig {
  pool: Pool;
  emailSender: EmailSenderPort;
  emailTemplateStore?: EmailTemplateOverrideProvider;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  rpID: string;
  rpName?: string;
  webauthnOrigins: string[];
  emailHmacPepper: string;
  isProduction?: boolean;
  trustProxy?: boolean;
  adminEmails?: string[];
  captcha?: {
    enabled: boolean;
    provider: "turnstile" | "hcaptcha";
    secretKey: string;
    expectedAction?: string;
    allowedHostnames?: string[];
  };
}

const OTP_EMAIL_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/email-otp/verify-email",
  "/email-otp/check-verification-otp",
]);

async function isEmailHmacBanned(pool: Pool, emailHmac: string): Promise<boolean> {
  const banTableRes = await pool.query(
    `SELECT 1
     FROM public.banned_email_hashes
     WHERE email_hmac = $1
       AND (expires_at IS NULL OR expires_at > now())
     LIMIT 1`,
    [emailHmac],
  );
  if ((banTableRes.rowCount ?? 0) > 0) {
    return true;
  }

  const userRes = await pool.query(
    `SELECT 1
     FROM public.users
     WHERE email_hmac = $1
       AND banned_at IS NOT NULL
     LIMIT 1`,
    [emailHmac],
  );
  return (userRes.rowCount ?? 0) > 0;
}

async function isUserIdBanned(pool: Pool, userId: string): Promise<boolean> {
  const res = await pool.query(
    `SELECT (
       u.banned_at IS NOT NULL
       OR EXISTS (
         SELECT 1
         FROM public.banned_email_hashes b
         WHERE b.email_hmac = u.email_hmac
           AND (b.expires_at IS NULL OR b.expires_at > now())
       )
     ) AS banned
     FROM public.users u
     WHERE u.id = $1
     LIMIT 1`,
    [userId],
  );
  return Boolean((res.rows[0] as { banned?: boolean } | undefined)?.banned);
}

export function createDropNoteAuth(config: DropNoteAuthConfig) {
  const {
    pool,
    emailSender,
    emailTemplateStore,
    secret,
    baseURL,
    trustedOrigins,
    rpID,
    rpName = "DropNote",
    webauthnOrigins,
    emailHmacPepper,
    isProduction = false,
    trustProxy = isProduction,
    adminEmails = [],
    captcha: captchaConfig,
  } = config;

  const normalizedAdminEmails = buildNormalizedAdminEmailSet(adminEmails);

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
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          category: "otp",
        });
      },
    }),
    passkey({
      rpID,
      rpName,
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
          modelName: "user_passkeys",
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
                  endpoints: ["/email-otp/send-verification-otp"],
                }
              : {
                  provider: "cloudflare-turnstile",
                  secretKey: captchaConfig.secretKey,
                  endpoints: ["/email-otp/send-verification-otp"],
                  expectedAction: captchaConfig.expectedAction,
                  allowedHostnames: captchaConfig.allowedHostnames,
                },
          ),
        ]
      : []),
  ];

  return betterAuth({
    appName: "DropNote",
    baseURL,
    basePath: "/api/auth",
    secret,
    trustedOrigins,
    database: pool,
    emailAndPassword: {
      enabled: false,
    },
    advanced: {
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
      modelName: "users",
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
        regionCode: {
          type: "string",
          required: false,
          input: false,
          fieldName: "region_code",
        },
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false,
          fieldName: "role",
        },
        strikeCount: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
          fieldName: "strike_count",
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
      modelName: "auth_sessions",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        userId: "user_id",
      },
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 120,
        strategy: "compact",
      },
    },
    account: {
      modelName: "auth_accounts",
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
      modelName: "auth_verifications",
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
        if (!ctx.path || !OTP_EMAIL_PATHS.has(ctx.path)) {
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
        const validation = evaluateAuthEmail(rawEmail, normalizedAdminEmails);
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
        if (await isEmailHmacBanned(pool, emailHmac)) {
          throw new APIError("FORBIDDEN", {
            code: "ACCOUNT_SUSPENDED",
            message: "This email address is not eligible to access DropNote.",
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
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/passkey/verify-registration" && ctx.path !== "/passkey/delete-passkey") {
          return;
        }
        const sessionUser = ctx.context.session?.user as { email?: string | null } | undefined;
        const recipientEmail = sessionUser?.email;
        if (!recipientEmail) return;

        const returned = ctx.context.returned;
        if (returned instanceof Response && !returned.ok) return;
        if (returned instanceof Error) return;

        const action = ctx.path === "/passkey/verify-registration" ? "added" : "removed";
        const body = ctx.body as Record<string, unknown> | undefined;
        const returnedObj =
          returned && typeof returned === "object"
            ? (returned as Record<string, unknown>)
            : null;
        const nestedPasskey =
          returnedObj?.passkey && typeof returnedObj.passkey === "object"
            ? (returnedObj.passkey as Record<string, unknown>)
            : null;
        const passkeyName =
          (typeof returnedObj?.name === "string" && returnedObj.name.trim()
            ? returnedObj.name.trim()
            : null) ??
          (typeof nestedPasskey?.name === "string" && nestedPasskey.name.trim()
            ? nestedPasskey.name.trim()
            : null) ??
          (typeof body?.name === "string" && body.name.trim() ? body.name.trim() : null);

        const timestampIso = new Date().toISOString();
        const rendered = await resolveManagedEmailTemplate({
          key: "passkey_changed",
          variables: {
            action,
            passkeyName: passkeyName?.trim() || "Device Passkey",
            timestampIso,
            appUrl: baseURL,
          },
          templateStore: emailTemplateStore,
          fallback: () =>
            renderPasskeyChangedEmail({
              action,
              passkeyName,
              timestampIso,
              appUrl: baseURL,
            }),
        });
        try {
          await emailSender.send({
            to: recipientEmail,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            category: "passkey",
          });
        } catch {
          /* non-fatal: keep passkey action resilient */
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const validation = evaluateAuthEmail(user.email, normalizedAdminEmails);
            if (!validation.ok) {
              if (validation.code === "DISPOSABLE_DOMAIN") {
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
            if (await isEmailHmacBanned(pool, emailHmac)) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message: "This email address is not eligible to access DropNote.",
              });
            }

            return {
              data: {
                ...user,
                email: validation.canonicalEmail,
                emailHmac,
                emailDomain: validation.domain,
                role: validation.isAdmin ? "admin" : "user",
                strikeCount: 0,
              },
            };
          },
          after: async (user) => {
            if (!user.email) return;
            const rendered = await resolveManagedEmailTemplate({
              key: "welcome",
              variables: { appUrl: baseURL },
              templateStore: emailTemplateStore,
              fallback: () => renderWelcomeEmail({ appUrl: baseURL }),
            });
            try {
              await emailSender.send({
                to: user.email,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                category: "welcome",
              });
            } catch {
              /* non-fatal: keep signup resilient */
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            if (await isUserIdBanned(pool, session.userId)) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message: "This account has been suspended.",
              });
            }
            const userRow = await pool.query(
              `SELECT email, role FROM public.users WHERE id = $1 LIMIT 1`,
              [session.userId],
            );
            const row = userRow.rows[0] as { email?: string | null; role?: string | null } | undefined;
            if (row?.email) {
              const evaluation = evaluateAuthEmail(row.email, normalizedAdminEmails);
              const isAdmin = evaluation.ok && evaluation.isAdmin;
              if (isAdmin && row.role !== "admin") {
                await pool.query(`UPDATE public.users SET role = 'admin' WHERE id = $1`, [session.userId]);
              } else if (!isAdmin && row.role === "admin") {
                await pool.query(`UPDATE public.users SET role = 'user' WHERE id = $1`, [session.userId]);
              }
            }
          },
          after: async (session) => {
            try {
              await pool.query(
                `UPDATE public.users SET last_active_at = now() WHERE id = $1::uuid`,
                [session.userId],
              );
            } catch {
              // non-fatal: preserve sign-in availability if activity stamp fails transiently
            }
          },
        },
      },
    },
  });
}

export type DropNoteAuth = ReturnType<typeof createDropNoteAuth>;
