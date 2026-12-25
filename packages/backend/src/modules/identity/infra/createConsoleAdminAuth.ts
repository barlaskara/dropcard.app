import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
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
import { resolveEffectiveConsoleRole } from "../domain/consoleRolePolicy";
import { computeEmailHmac } from "../domain/EmailHmac";
import {
  buildDefaultPasskeyNickname,
  validatePasskeyNickname,
} from "../domain/passkeyLabel";

export interface ConsoleAuthAuditEvent {
  adminUserId: string | null;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  metadata?: Record<string, unknown>;
}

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
  moderatorEmails?: string[];
  onAuditEvent?: (event: ConsoleAuthAuditEvent) => Promise<void> | void;
  isProduction?: boolean;
}

const CONSOLE_EMAIL_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/email-otp/verify-email",
  "/email-otp/check-verification-otp",
]);

const CONSOLE_DENIED_MESSAGE = "Access to Admin Console is restricted to authorized operators.";

const CONSOLE_AUDIT_PATH_ACTIONS: Record<string, { action: string; targetType: string }> = {
  "/sign-in/email-otp": { action: "console_login", targetType: "console_session" },
  "/passkey/verify-authentication": { action: "console_login", targetType: "console_session" },
  "/sign-out": { action: "console_logout", targetType: "console_session" },
  "/passkey/verify-registration": {
    action: "console_passkey_added",
    targetType: "console_passkey",
  },
  "/passkey/update-passkey": {
    action: "console_passkey_updated",
    targetType: "console_passkey",
  },
  "/passkey/delete-passkey": {
    action: "console_passkey_removed",
    targetType: "console_passkey",
  },
};

async function assertAuthorizedOperatorEmail(
  pool: Pool,
  rawEmail: string,
  adminEmails: readonly string[],
  moderatorEmails: readonly string[],
  normalizedAdminEmails: ReadonlySet<string>,
  normalizedModeratorEmails: ReadonlySet<string>,
): Promise<{ canonicalEmail: string; role: "super_admin" | "moderator" }> {
  const check = normalizeAndValidateBusinessEmail(rawEmail);
  if (!check.ok) {
    throw new APIError("BAD_REQUEST", {
      code: check.code,
      message: check.message,
    });
  }

  const canonical = check.canonicalEmail;
  if (normalizedAdminEmails.has(canonical)) {
    return { canonicalEmail: canonical, role: "super_admin" };
  }
  if (normalizedModeratorEmails.has(canonical)) {
    return { canonicalEmail: canonical, role: "moderator" };
  }

  const existingRes = await pool.query(
    `SELECT role, banned_at FROM public.console_users WHERE lower(email) = lower($1) LIMIT 1`,
    [canonical],
  );
  const existing = existingRes.rows[0] as
    | { role?: string | null; banned_at?: string | Date | null }
    | undefined;

  const effectiveRole = existing
    ? resolveEffectiveConsoleRole({
        email: canonical,
        dbRole: existing.role,
        bannedAt: existing.banned_at,
        adminEmails,
        moderatorEmails,
      })
    : null;

  if (!effectiveRole) {
    throw new APIError("FORBIDDEN", {
      code: "ADMIN_ACCESS_DENIED",
      message: CONSOLE_DENIED_MESSAGE,
    });
  }
  return { canonicalEmail: canonical, role: effectiveRole };
}

function isFailedHookReturn(returned: unknown): boolean {
  if (returned instanceof Error) return true;
  if (returned instanceof Response && !returned.ok) return true;
  return false;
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
    moderatorEmails = [],
    onAuditEvent,
    isProduction = false,
  } = config;

  const normalizedAdminEmails = buildNormalizedAdminEmailSet([...adminEmails]);
  const normalizedModeratorEmails = buildNormalizedAdminEmailSet([...moderatorEmails]);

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
        role: {
          type: "string",
          required: false,
          defaultValue: "moderator",
          input: false,
          fieldName: "role",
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
    ],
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
        if (!ctx.path || !CONSOLE_EMAIL_PATHS.has(ctx.path)) {
          return;
        }
        const body = ctx.body as Record<string, unknown> | undefined;
        const rawEmail = typeof body?.email === "string" ? body.email : "";
        const { canonicalEmail } = await assertAuthorizedOperatorEmail(
          pool,
          rawEmail,
          adminEmails,
          moderatorEmails,
          normalizedAdminEmails,
          normalizedModeratorEmails,
        );
        return {
          context: {
            body: {
              ...body,
              email: canonicalEmail,
            },
          },
        };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (!onAuditEvent || !ctx.path) return;
        const mapping = CONSOLE_AUDIT_PATH_ACTIONS[ctx.path];
        if (!mapping) return;
        if (isFailedHookReturn(ctx.context.returned)) return;

        const sessionUser =
          (ctx.context.newSession?.user as { id?: string; email?: string | null } | undefined) ??
          (ctx.context.session?.user as { id?: string; email?: string | null } | undefined);
        const body = ctx.body as Record<string, unknown> | undefined;
        const returnedObj =
          ctx.context.returned && typeof ctx.context.returned === "object"
            ? (ctx.context.returned as Record<string, unknown>)
            : null;
        const returnedUser =
          returnedObj?.user && typeof returnedObj.user === "object"
            ? (returnedObj.user as { id?: string; email?: string | null })
            : null;

        const adminUserId = sessionUser?.id ?? returnedUser?.id ?? null;
        const adminEmail =
          sessionUser?.email?.trim() ||
          returnedUser?.email?.trim() ||
          (typeof body?.email === "string" ? body.email.trim() : "");
        if (!adminEmail) return;

        const targetId =
          (typeof returnedObj?.id === "string" ? returnedObj.id : null) ??
          (returnedObj?.passkey &&
          typeof returnedObj.passkey === "object" &&
          typeof (returnedObj.passkey as Record<string, unknown>).id === "string"
            ? String((returnedObj.passkey as Record<string, unknown>).id)
            : null) ??
          (typeof body?.id === "string" ? body.id : null) ??
          adminUserId ??
          adminEmail;

        const metadata: Record<string, unknown> = {
          method: ctx.path === "/passkey/verify-authentication" ? "passkey" : "email_otp",
        };
        if (ctx.path !== "/sign-in/email-otp" && ctx.path !== "/passkey/verify-authentication") {
          delete metadata.method;
        }
        if (ctx.path === "/passkey/update-passkey" && typeof body?.name === "string") {
          metadata.name = body.name.trim().slice(0, 80);
        }

        try {
          await onAuditEvent({
            adminUserId,
            adminEmail,
            action: mapping.action,
            targetType: mapping.targetType,
            targetId,
            reason: null,
            metadata,
          });
        } catch {
          /* non-fatal: keep console auth resilient if audit insert fails transiently */
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const { canonicalEmail, role } = await assertAuthorizedOperatorEmail(
              pool,
              user.email,
              adminEmails,
              moderatorEmails,
              normalizedAdminEmails,
              normalizedModeratorEmails,
            );
            return {
              data: {
                ...user,
                email: canonicalEmail,
                emailHmac: computeEmailHmac(canonicalEmail, emailHmacPepper),
                role,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const res = await pool.query(
              `SELECT email, role, banned_at FROM public.console_users WHERE id = $1 LIMIT 1`,
              [session.userId],
            );
            const row = res.rows[0] as
              | { email?: string | null; role?: string | null; banned_at?: string | Date | null }
              | undefined;
            const effectiveRole = resolveEffectiveConsoleRole({
              email: row?.email,
              dbRole: row?.role,
              bannedAt: row?.banned_at,
              adminEmails,
              moderatorEmails,
            });
            if (!effectiveRole) {
              throw new APIError("FORBIDDEN", {
                code: "ADMIN_ACCESS_DENIED",
                message: CONSOLE_DENIED_MESSAGE,
              });
            }
            if (row && effectiveRole !== row.role) {
              await pool.query(`UPDATE public.console_users SET role = $2 WHERE id = $1`, [
                session.userId,
                effectiveRole,
              ]);
            }
          },
        },
      },
    },
  });
}

export type DropNoteConsoleAuth = ReturnType<typeof createConsoleAdminAuth>;
