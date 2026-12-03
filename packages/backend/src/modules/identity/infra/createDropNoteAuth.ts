import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { bearer, captcha, emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import type { Pool } from "pg";
import { normalizeAndValidateTrustedEmail } from "@dropnote/contracts";
import {
  renderOtpLoginEmail,
  renderPasskeyChangedEmail,
  renderWelcomeEmail,
  type EmailSenderPort,
} from "../../../kernel/email";
import { computeEmailHmac } from "../domain/EmailHmac";

export interface DropNoteAuthConfig {
  pool: Pool;
  emailSender: EmailSenderPort;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  rpID: string;
  rpName?: string;
  webauthnOrigins: string[];
  emailHmacPepper: string;
  isProduction?: boolean;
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

function extractAbuseBlockIdentifiers(headers: Headers | undefined, pepper: string): string[] {
  if (!headers) return [];
  const identifiers: string[] = [];

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  const forwardedFirst = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = headers.get("x-real-ip")?.trim();
  const clientIp = cfIp || forwardedFirst || realIp;
  if (clientIp) {
    identifiers.push(`abuse_block:ip:${computeEmailHmac(clientIp, pepper)}`);
  }

  const cookieHeader = headers.get("cookie") ?? "";
  const deviceMatch = cookieHeader.match(/(?:^|;\s*)mb_device=([^;]+)/);
  const deviceCookie = deviceMatch?.[1]?.trim();
  if (deviceCookie) {
    identifiers.push(`abuse_block:dev:${computeEmailHmac(deviceCookie, pepper)}`);
  }

  return identifiers;
}

async function isCallerAbuseBlocked(pool: Pool, identifiers: string[]): Promise<boolean> {
  if (identifiers.length === 0) return false;
  const res = await pool.query(
    `SELECT 1
     FROM public.auth_verifications
     WHERE identifier = ANY($1::text[])
       AND expires_at > now()
     LIMIT 1`,
    [identifiers],
  );
  return (res.rowCount ?? 0) > 0;
}

async function recordCallerAbuseBlock(
  pool: Pool,
  identifiers: string[],
  reason: string,
  ttlHours = 24,
): Promise<void> {
  if (identifiers.length === 0) return;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
  try {
    await pool.query(
      `DELETE FROM public.auth_verifications WHERE identifier = ANY($1::text[])`,
      [identifiers],
    );
    for (const identifier of identifiers) {
      await pool.query(
        `INSERT INTO public.auth_verifications (identifier, value, expires_at)
         VALUES ($1, $2, $3)`,
        [identifier, reason, expiresAt],
      );
    }
  } catch {
    /* non-fatal: keep rejection clean even if storage fails */
  }
}

export function createDropNoteAuth(config: DropNoteAuthConfig) {
  const {
    pool,
    emailSender,
    secret,
    baseURL,
    trustedOrigins,
    rpID,
    rpName = "DropNote",
    webauthnOrigins,
    emailHmacPepper,
    adminEmails = [],
    captcha: captchaConfig,
  } = config;

  const normalizedAdminEmails = new Set<string>();
  for (const rawAdmin of adminEmails) {
    const check = normalizeAndValidateTrustedEmail(rawAdmin);
    if (check.ok) {
      normalizedAdminEmails.add(check.canonicalEmail);
    } else if (rawAdmin.trim()) {
      normalizedAdminEmails.add(rawAdmin.trim().toLowerCase());
    }
  }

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
        const rendered = renderOtpLoginEmail({
          code: otp,
          expiresMinutes: 10,
          appUrl: baseURL,
        });
        await emailSender.send({
          to: email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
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
        if (!ctx.path || !OTP_EMAIL_PATHS.has(ctx.path)) {
          return;
        }
        const blockIds = extractAbuseBlockIdentifiers(
          ctx.headers ?? ctx.request?.headers,
          emailHmacPepper,
        );
        if (await isCallerAbuseBlocked(pool, blockIds)) {
          throw new APIError("FORBIDDEN", {
            message: "Access blocked. Further authentication requests are not permitted.",
          });
        }

        const body = ctx.body as Record<string, unknown> | undefined;
        const rawEmail = typeof body?.email === "string" ? body.email : "";
        const validation = normalizeAndValidateTrustedEmail(rawEmail);
        if (!validation.ok) {
          if (validation.code === "DISPOSABLE_DOMAIN") {
            await recordCallerAbuseBlock(pool, blockIds, "disposable_email", 24);
            throw new APIError("FORBIDDEN", {
              message: validation.message,
            });
          }
          throw new APIError("BAD_REQUEST", {
            message: validation.message,
          });
        }

        const emailHmac = computeEmailHmac(validation.canonicalEmail, emailHmacPepper);
        if (await isEmailHmacBanned(pool, emailHmac)) {
          throw new APIError("FORBIDDEN", {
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
        const passkeyName = typeof body?.name === "string" ? body.name : null;

        const rendered = renderPasskeyChangedEmail({
          action,
          passkeyName,
          timestampIso: new Date().toISOString(),
          appUrl: baseURL,
        });
        try {
          await emailSender.send({
            to: recipientEmail,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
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
            const validation = normalizeAndValidateTrustedEmail(user.email);
            if (!validation.ok) {
              throw new APIError(
                validation.code === "DISPOSABLE_DOMAIN" ? "FORBIDDEN" : "BAD_REQUEST",
                {
                  message: validation.message,
                },
              );
            }

            const emailHmac = computeEmailHmac(validation.canonicalEmail, emailHmacPepper);
            if (await isEmailHmacBanned(pool, emailHmac)) {
              throw new APIError("FORBIDDEN", {
                message: "This email address is not eligible to access DropNote.",
              });
            }

            const isAdminEmail = normalizedAdminEmails.has(validation.canonicalEmail);
            return {
              data: {
                ...user,
                email: validation.canonicalEmail,
                emailHmac,
                emailDomain: validation.domain,
                role: isAdminEmail ? "admin" : "user",
                strikeCount: 0,
              },
            };
          },
          after: async (user) => {
            if (!user.email) return;
            const rendered = renderWelcomeEmail({ appUrl: baseURL });
            try {
              await emailSender.send({
                to: user.email,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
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
                message: "This account has been suspended.",
              });
            }
            if (normalizedAdminEmails.size > 0) {
              const userRow = await pool.query(
                `SELECT email, role FROM public.users WHERE id = $1 LIMIT 1`,
                [session.userId],
              );
              const row = userRow.rows[0] as { email?: string | null; role?: string | null } | undefined;
              if (row?.email && row.role !== "admin") {
                const normalized = normalizeAndValidateTrustedEmail(row.email);
                const canonical = normalized.ok ? normalized.canonicalEmail : row.email.trim().toLowerCase();
                if (normalizedAdminEmails.has(canonical)) {
                  await pool.query(`UPDATE public.users SET role = 'admin' WHERE id = $1`, [session.userId]);
                }
              }
            }
          },
        },
      },
    },
  });
}

export type DropNoteAuth = ReturnType<typeof createDropNoteAuth>;
