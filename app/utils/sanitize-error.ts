export interface SanitizeErrorOptions {
  offlineMessage?: string;
  expiredMessage?: string;
  sessionMessage?: string;
  freshSessionMessage?: string;
}

const DEFAULT_OFFLINE_MSG = "You are currently offline. Check your connection and try again.";
const DEFAULT_EXPIRED_MSG = "This conversation or note has expired or is no longer available.";
const DEFAULT_SESSION_MSG = "Your session has expired. Please reload or sign in again.";
const DEFAULT_FRESH_SESSION_MSG =
  "For your security, this action requires a recent sign-in. Please sign out and sign back in, then try again.";
const DEFAULT_TIMEOUT_MSG = "The request timed out. Please try again.";
const DEFAULT_CHUNK_MSG = "A new version of DropNote is available. Please reload.";

const SAFE_CREDENTIAL_MESSAGES = [
  "invalid login credentials",
  "email not confirmed",
  "invalid email or password",
  "current password is incorrect",
  "token has expired or is invalid",
  "otp_expired",
  "email rate limit exceeded",
  "for security purposes, you can only request this after",
  "new password should be different from the old password",
  "password should be at least",
];

const CHUNK_LOAD_RE =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|loading chunk/i;

const TIMEOUT_RE =
  /\btimeout\b|timed out|the operation was aborted|aborterror/i;

const NETWORK_OFFLINE_RE =
  /failed to fetch|fetch failed|networkerror|network request failed|load failed|the internet connection appears to be offline|net::err_|err_internet_disconnected|err_network_changed|err_name_not_resolved|econnrefused|econnreset|enotfound|etimedout|eai_again|<no response>|network is unreachable|offline/i;

const UNSAFE_TECHNICAL_RE =
  /https?:\/\/|wss?:\/\/|file:\/\/|\/api\/|\/rest\/v1\/|\/auth\/v1\/|\/storage\/v1\/|\/functions\/v1\/|\[(?:get|post|put|patch|delete|head)\]|<no response>|\bat\s+[^\n]+\s*\(|\.(?:ts|js|mjs|cjs|vue):\d+|webpack:\/\/|vite:\/\/|\b(?:typeerror|referenceerror|syntaxerror|rangeerror|fetcherror|aborterror|domexception)\b|\bpgrst\d*\b|\bsqlstate\b|postgres|supabase|row-level security|violates|duplicate key|syntax error at|relation\s+"|column\s+"|service_role|\berrno\b|\bsyscall\b|unexpected token|json\.parse/i;

export function getErrorStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  const data = e.data && typeof e.data === "object" ? (e.data as Record<string, unknown>) : undefined;
  const resp =
    e.response && typeof e.response === "object"
      ? (e.response as Record<string, unknown>)
      : undefined;

  const raw = e.statusCode ?? e.status ?? data?.statusCode ?? resp?.status;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  return undefined;
}

export function extractRawErrorText(err: unknown): string {
  if (typeof err === "string") return err;
  if (!err || typeof err !== "object") return "";
  const e = err as Record<string, unknown>;
  const data = e.data && typeof e.data === "object" ? (e.data as Record<string, unknown>) : undefined;
  const candidates = [data?.statusMessage, data?.message, e.statusMessage, e.message];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c;
  }
  return "";
}

export class ApiClientError extends Error {
  statusCode?: number;
  isOffline: boolean;
  isExpired: boolean;
  isSessionExpired: boolean;
  isTimeout: boolean;
  isChunkError: boolean;
  data?: Record<string, unknown>;

  constructor(
    message: string,
    meta?: {
      statusCode?: number;
      isOffline?: boolean;
      isExpired?: boolean;
      isSessionExpired?: boolean;
      isTimeout?: boolean;
      isChunkError?: boolean;
      data?: Record<string, unknown>;
    },
  ) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = meta?.statusCode;
    this.isOffline = Boolean(meta?.isOffline);
    this.isExpired = Boolean(meta?.isExpired);
    this.isSessionExpired = Boolean(meta?.isSessionExpired);
    this.isTimeout = Boolean(meta?.isTimeout);
    this.isChunkError = Boolean(meta?.isChunkError);
    this.data = meta?.data;
  }
}

export function isChunkLoadError(err: unknown): boolean {
  if (err instanceof ApiClientError && err.isChunkError) return true;
  const raw = extractRawErrorText(err);
  return Boolean(raw && CHUNK_LOAD_RE.test(raw));
}

export function isTimeoutError(err: unknown): boolean {
  if (err instanceof ApiClientError && err.isTimeout) return true;
  const status = getErrorStatusCode(err);
  if (status === 408 || status === 504) return true;
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return true;
  }
  const raw = extractRawErrorText(err);
  return Boolean(raw && TIMEOUT_RE.test(raw));
}

export function isNetworkOfflineError(err: unknown): boolean {
  if (err instanceof ApiClientError && err.isOffline) return true;
  if (isChunkLoadError(err)) return false;
  if (isTimeoutError(err)) {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  const status = getErrorStatusCode(err);
  if (typeof status === "number" && status >= 400 && status < 500 && status !== 408) {
    return false;
  }

  const raw = extractRawErrorText(err);
  if (raw && NETWORK_OFFLINE_RE.test(raw)) return true;
  if (status === 0) return true;
  if (status === 503 && /offline/i.test(raw)) return true;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  return false;
}

export function isExpiredOrMissingError(err: unknown): boolean {
  if (err instanceof ApiClientError && err.isExpired) return true;
  const status = getErrorStatusCode(err);
  if (status === 401 || status === 403 || isSessionExpiredError(err)) return false;
  if (status === 404 || status === 410) return true;
  const raw = extractRawErrorText(err).toLowerCase();
  return (
    raw.includes("expired") ||
    raw.includes("burned") ||
    raw.includes("not found") ||
    raw.includes("no longer active") ||
    raw.includes("removed")
  );
}

const FRESH_SESSION_RE = /session is not fresh|session_not_fresh|fresh session/i;

export function isFreshSessionRequiredError(err: unknown): boolean {
  if (err && typeof err === "object") {
    const e = err as Record<string, unknown>;
    const data = e.data && typeof e.data === "object" ? (e.data as Record<string, unknown>) : undefined;
    const rawCode = e.code ?? data?.code;
    if (typeof rawCode === "string" && rawCode.trim().toUpperCase() === "SESSION_NOT_FRESH") {
      return true;
    }
  }
  const raw = extractRawErrorText(err);
  return Boolean(raw && FRESH_SESSION_RE.test(raw));
}

export function isSessionExpiredError(err: unknown): boolean {
  if (err instanceof ApiClientError && err.isSessionExpired) return true;
  const status = getErrorStatusCode(err);
  if (status === 401) return true;
  const raw = extractRawErrorText(err).toLowerCase();
  return (
    raw.includes("jwt expired") ||
    raw.includes("session_not_found") ||
    raw.includes("refresh_token_not_found") ||
    raw.includes("invalid jwt")
  );
}

function isSafeUserString(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 220) return false;
  if (trimmed.includes("\n") || trimmed.includes("\r")) return false;
  if (UNSAFE_TECHNICAL_RE.test(trimmed)) return false;
  if (NETWORK_OFFLINE_RE.test(trimmed)) return false;
  return true;
}

export function sanitizeErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
  options?: SanitizeErrorOptions,
): string {
  const status = getErrorStatusCode(err);
  const raw = extractRawErrorText(err).replace(/\s+/g, " ").trim();
  const rawLower = raw.toLowerCase();

  if (isChunkLoadError(err)) {
    return DEFAULT_CHUNK_MSG;
  }

  if (isTimeoutError(err) && !(typeof navigator !== "undefined" && navigator.onLine === false)) {
    return DEFAULT_TIMEOUT_MSG;
  }

  if (isNetworkOfflineError(err)) {
    return options?.offlineMessage ?? DEFAULT_OFFLINE_MSG;
  }

  if (status === 401 || isSessionExpiredError(err)) {
    if (SAFE_CREDENTIAL_MESSAGES.some((phrase) => rawLower.includes(phrase)) && isSafeUserString(raw)) {
      return raw;
    }
    return options?.sessionMessage ?? DEFAULT_SESSION_MSG;
  }

  if (status === 404 || status === 410) {
    if (options?.expiredMessage) return options.expiredMessage;
    if (isSafeUserString(raw)) return raw;
    return DEFAULT_EXPIRED_MSG;
  }

  if (status === 429) {
    return "Too many requests right now. Please wait a moment and try again.";
  }

  if (typeof status === "number" && status >= 500) {
    return fallback;
  }

  if (/otp_expired|token has expired or is invalid/i.test(rawLower)) {
    return "That 6-digit code has expired or is invalid. Request a new code and try again.";
  }

  if (/invalid login credentials/i.test(rawLower)) {
    return "Incorrect email or password.";
  }

  if (isFreshSessionRequiredError(err)) {
    return options?.freshSessionMessage ?? DEFAULT_FRESH_SESSION_MSG;
  }

  if (isSafeUserString(raw)) {
    return raw;
  }

  return fallback;
}
