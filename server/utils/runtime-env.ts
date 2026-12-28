import process from "node:process";
import {
  resolveChatRetentionConfig,
  type ChatRetentionConfig,
} from "@dropnote/contracts";

export type DropNoteRuntimeMode = "local" | "production";

export interface DropNoteRuntimeEnv {
  mode: DropNoteRuntimeMode;
  isProduction: boolean;
  betterAuthUrl: string;
  webauthnRpId: string;
  webauthnOrigins: string[];
  hostAuthUrl: string;
  hostWebauthnRpId: string;
  hostWebauthnOrigins: string[];
  consoleAuthUrl: string;
  consoleWebauthnRpId: string;
  consoleWebauthnOrigins: string[];
  turnstileAllowedHostnames: string[];
  hostTurnstileAllowedHostnames: string[];
  emailProvider: string;
  useSecureCookies: boolean;
  trustProxy: boolean;
  adminEmails: string[];
  moderatorEmails: string[];
  radarSpacesEnabled: boolean;
  radarSpacesAllowlistEmails: string[];
  hostModeEnabled: boolean;
  hostModeAllowlistEmails: string[];
  chatRetention: ChatRetentionConfig;
}

interface PickEnvOptions {
  localKey: string;
  prodKey: string;
  fallbackKey: string;
  localDefault: string;
  prodDefault: string;
}

function pickEnv(
  env: Record<string, string | undefined>,
  isProduction: boolean,
  options: PickEnvOptions,
): string {
  const primaryKey = isProduction ? options.prodKey : options.localKey;
  const fallbackDefault = isProduction ? options.prodDefault : options.localDefault;

  const primaryVal = env[primaryKey]?.trim();
  if (primaryVal) return primaryVal;

  const sharedVal = env[options.fallbackKey]?.trim();
  if (sharedVal) return sharedVal;

  return fallbackDefault;
}

function extractHostname(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.includes("://")) {
      return new URL(trimmed).hostname.toLowerCase() || null;
    }
    return new URL(`https://${trimmed}`).hostname.toLowerCase() || null;
  } catch {
    return trimmed.split(":")[0]?.toLowerCase() || null;
  }
}

function expandWwwSiblingOrigins(origins: string[]): string[] {
  const expanded: string[] = [];
  for (const raw of origins) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      const origin = parsed.origin;
      expanded.push(origin);

      const host = parsed.hostname.toLowerCase();
      const isIpOrLocal =
        host === "localhost" || /^\d+(\.\d+){3}$/.test(host) || host.includes(":");
      if (parsed.protocol !== "https:" || isIpOrLocal) {
        continue;
      }

      const portSuffix = parsed.port ? `:${parsed.port}` : "";
      if (host.startsWith("www.")) {
        const apex = host.slice(4);
        if (apex.includes(".")) {
          expanded.push(`${parsed.protocol}//${apex}${portSuffix}`);
        }
      } else if (host.split(".").length === 2) {
        expanded.push(`${parsed.protocol}//www.${host}${portSuffix}`);
      }
    } catch {
      expanded.push(trimmed);
    }
  }
  return Array.from(new Set(expanded));
}

function resolveMode(env: Record<string, string | undefined>): DropNoteRuntimeMode {
  const override = env.DROPNOTE_ENV?.trim().toLowerCase();
  if (override === "production" || override === "prod") {
    return "production";
  }
  if (override === "local" || override === "development" || override === "dev") {
    return "local";
  }
  return env.NODE_ENV === "production" ? "production" : "local";
}

/**
 * Resolves localhost vs production runtime settings from a single `.env` (or platform env),
 * supporting optional `*_LOCAL` and `*_PROD` overrides alongside `DROPNOTE_ENV`.
 */
export function resolveDropNoteRuntimeEnv(
  env: Record<string, string | undefined> = process.env,
): DropNoteRuntimeEnv {
  const mode = resolveMode(env);
  const isProduction = mode === "production";

  const betterAuthUrl = pickEnv(env, isProduction, {
    localKey: "BETTER_AUTH_URL_LOCAL",
    prodKey: "BETTER_AUTH_URL_PROD",
    fallbackKey: "BETTER_AUTH_URL",
    localDefault: "http://localhost:3000",
    prodDefault: "https://dropnote.ch",
  }).replace(/\/+$/, "");

  const webauthnRpId = pickEnv(env, isProduction, {
    localKey: "WEBAUTHN_RP_ID_LOCAL",
    prodKey: "WEBAUTHN_RP_ID_PROD",
    fallbackKey: "WEBAUTHN_RP_ID",
    localDefault: "localhost",
    prodDefault: "dropnote.ch",
  });

  const rawOrigins = pickEnv(env, isProduction, {
    localKey: "WEBAUTHN_ORIGINS_LOCAL",
    prodKey: "WEBAUTHN_ORIGINS_PROD",
    fallbackKey: "WEBAUTHN_ORIGINS",
    localDefault: "",
    prodDefault: "",
  });

  const parsedOrigins = rawOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const webauthnOrigins =
    parsedOrigins.length > 0
      ? expandWwwSiblingOrigins([betterAuthUrl, ...parsedOrigins])
      : expandWwwSiblingOrigins(
          isProduction
            ? [betterAuthUrl, "https://dropnote.ch", "https://www.dropnote.ch"]
            : [betterAuthUrl, "http://localhost:3000", "http://127.0.0.1:3000"],
        );

  const hostAuthUrl = pickEnv(env, isProduction, {
    localKey: "HOST_AUTH_URL_LOCAL",
    prodKey: "HOST_AUTH_URL_PROD",
    fallbackKey: "HOST_AUTH_URL",
    localDefault: "http://host.localhost:3000",
    prodDefault: "https://host.dropnote.ch",
  }).replace(/\/+$/, "");

  const hostWebauthnRpId = pickEnv(env, isProduction, {
    localKey: "HOST_WEBAUTHN_RP_ID_LOCAL",
    prodKey: "HOST_WEBAUTHN_RP_ID_PROD",
    fallbackKey: "HOST_WEBAUTHN_RP_ID",
    localDefault: extractHostname(hostAuthUrl) ?? "host.localhost",
    prodDefault: extractHostname(hostAuthUrl) ?? "host.dropnote.ch",
  });

  const hostWebauthnOrigins = Array.from(
    new Set(
      [hostAuthUrl, ...(env.HOST_WEBAUTHN_ORIGINS ?? "").split(",").map((s) => s.trim())].filter(
        Boolean,
      ),
    ),
  );

  const consoleAuthUrl = pickEnv(env, isProduction, {
    localKey: "CONSOLE_AUTH_URL_LOCAL",
    prodKey: "CONSOLE_AUTH_URL_PROD",
    fallbackKey: "CONSOLE_AUTH_URL",
    localDefault: "http://console.localhost:3000",
    prodDefault: "https://console.dropnote.ch",
  }).replace(/\/+$/, "");

  const consoleWebauthnRpId = pickEnv(env, isProduction, {
    localKey: "CONSOLE_WEBAUTHN_RP_ID_LOCAL",
    prodKey: "CONSOLE_WEBAUTHN_RP_ID_PROD",
    fallbackKey: "CONSOLE_WEBAUTHN_RP_ID",
    localDefault: extractHostname(consoleAuthUrl) ?? "console.localhost",
    prodDefault: extractHostname(consoleAuthUrl) ?? "console.dropnote.ch",
  });

  const consoleWebauthnOrigins = Array.from(
    new Set(
      [
        consoleAuthUrl,
        ...(env.CONSOLE_WEBAUTHN_ORIGINS ?? "").split(",").map((s) => s.trim()),
      ].filter(Boolean),
    ),
  );

  const rawTurnstileHostnames = pickEnv(env, isProduction, {
    localKey: "TURNSTILE_HOSTNAMES_LOCAL",
    prodKey: "TURNSTILE_HOSTNAMES_PROD",
    fallbackKey: "TURNSTILE_HOSTNAMES",
    localDefault: "",
    prodDefault: "",
  });

  const parsedTurnstileHostnames = rawTurnstileHostnames
    .split(",")
    .map((entry) => extractHostname(entry))
    .filter((host): host is string => Boolean(host));

  const derivedTurnstileHostnames =
    parsedTurnstileHostnames.length > 0
      ? parsedTurnstileHostnames
      : [
          ...[betterAuthUrl, ...webauthnOrigins]
            .map((entry) => extractHostname(entry))
            .filter((host): host is string => Boolean(host)),
          ...(isProduction ? [] : ["localhost", "127.0.0.1"]),
        ];

  const turnstileAllowedHostnames = Array.from(
    new Set(
      isProduction
        ? derivedTurnstileHostnames.filter((host) => host !== "localhost" && host !== "127.0.0.1")
        : derivedTurnstileHostnames,
    ),
  );

  const derivedHostTurnstileHostnames = [
    ...parsedTurnstileHostnames,
    ...[hostAuthUrl, ...hostWebauthnOrigins]
      .map((entry) => extractHostname(entry))
      .filter((host): host is string => Boolean(host)),
    ...(isProduction ? [] : ["host.localhost", "localhost", "127.0.0.1", "host.dropnote.test"]),
  ];

  const hostTurnstileAllowedHostnames = Array.from(
    new Set(
      isProduction
        ? derivedHostTurnstileHostnames.filter(
            (host) => host !== "localhost" && host !== "127.0.0.1" && host !== "host.localhost",
          )
        : derivedHostTurnstileHostnames,
    ),
  );

  // Blank defaults let `createEmailSenderFromConfig` auto-use SMTP whenever `SMTP_HOST` is set.
  const emailProvider = pickEnv(env, isProduction, {
    localKey: "EMAIL_PROVIDER_LOCAL",
    prodKey: "EMAIL_PROVIDER_PROD",
    fallbackKey: "EMAIL_PROVIDER",
    localDefault: "",
    prodDefault: "",
  });

  const rawTrustProxy = env.TRUST_PROXY?.trim().toLowerCase();
  const trustProxy =
    rawTrustProxy === "true" || rawTrustProxy === "1"
      ? true
      : rawTrustProxy === "false" || rawTrustProxy === "0"
        ? false
        : isProduction || Boolean(env.VERCEL || env.CF_PAGES);

  const adminEmails = (env.DROPNOTE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  const moderatorEmails = (env.DROPNOTE_MODERATOR_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  const rawRadarSpacesEnabled = pickEnv(env, isProduction, {
    localKey: "RADAR_SPACES_ENABLED_LOCAL",
    prodKey: "RADAR_SPACES_ENABLED_PROD",
    fallbackKey: "RADAR_SPACES_ENABLED",
    localDefault: "false",
    prodDefault: "false",
  }).toLowerCase();
  const radarSpacesEnabled = rawRadarSpacesEnabled === "true" || rawRadarSpacesEnabled === "1";

  const radarSpacesAllowlistEmails = (env.RADAR_SPACES_ALLOWLIST_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  const rawHostModeEnabled = pickEnv(env, isProduction, {
    localKey: "HOST_MODE_ENABLED_LOCAL",
    prodKey: "HOST_MODE_ENABLED_PROD",
    fallbackKey: "HOST_MODE_ENABLED",
    localDefault: "false",
    prodDefault: "false",
  }).toLowerCase();
  const hostModeEnabled = rawHostModeEnabled === "true" || rawHostModeEnabled === "1";

  const hostModeAllowlistEmails = (env.HOST_MODE_ALLOWLIST_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  return {
    mode,
    isProduction,
    betterAuthUrl,
    webauthnRpId,
    webauthnOrigins,
    hostAuthUrl,
    hostWebauthnRpId,
    hostWebauthnOrigins,
    consoleAuthUrl,
    consoleWebauthnRpId,
    consoleWebauthnOrigins,
    turnstileAllowedHostnames,
    hostTurnstileAllowedHostnames,
    emailProvider,
    useSecureCookies: betterAuthUrl.startsWith("https://"),
    trustProxy,
    adminEmails,
    moderatorEmails,
    radarSpacesEnabled,
    radarSpacesAllowlistEmails,
    hostModeEnabled,
    hostModeAllowlistEmails,
    chatRetention: resolveChatRetentionConfig(env),
  };
}
