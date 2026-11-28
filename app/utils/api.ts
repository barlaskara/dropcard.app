import { supabase } from "./supabase";
import {
  ApiClientError,
  getErrorStatusCode,
  isChunkLoadError,
  isExpiredOrMissingError,
  isNetworkOfflineError,
  isSessionExpiredError,
  isTimeoutError,
  sanitizeErrorMessage,
} from "./sanitize-error";
import { getActiveNuxtApp } from "./nuxt-context";
import { reportNetworkOffline, reportNetworkOnline } from "~/composables/useOnlineStatus";

function extractErrorData(err: unknown): Record<string, unknown> | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  if (e.data && typeof e.data === "object" && !Array.isArray(e.data)) {
    return e.data as Record<string, unknown>;
  }
  return undefined;
}

function wrapApiError(err: unknown): ApiClientError {
  const statusCode = getErrorStatusCode(err);
  const data = extractErrorData(err);
  const isChunkError = isChunkLoadError(err);
  const isTimeout = !isChunkError && isTimeoutError(err);
  const isOffline = !isChunkError && !isTimeout && isNetworkOfflineError(err);
  const isSessionExpired = !isOffline && !isTimeout && isSessionExpiredError(err);
  const isExpired = !isOffline && !isTimeout && !isSessionExpired && isExpiredOrMissingError(err);

  if (isOffline) {
    reportNetworkOffline();
  }

  const safeMessage = sanitizeErrorMessage(err, "Could not complete this request. Please try again.");
  return new ApiClientError(safeMessage, {
    statusCode,
    isOffline,
    isExpired,
    isSessionExpired,
    isTimeout,
    isChunkError,
    data,
  });
}

async function getFetcher() {
  const nuxtApp = getActiveNuxtApp();
  if (nuxtApp && "$api" in nuxtApp && typeof (nuxtApp as { $api?: typeof $fetch }).$api === "function") {
    return (nuxtApp as { $api: typeof $fetch }).$api;
  }
  return $fetch;
}

async function getFallbackAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {
    // ignore
  }
  return {};
}

export async function apiPost<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    reportNetworkOffline();
    throw new ApiClientError("You are currently offline. Check your connection and try again.", {
      isOffline: true,
    });
  }
  const fetcher = await getFetcher();
  const headers = fetcher === $fetch ? await getFallbackAuthHeaders() : undefined;
  try {
    const res = (await fetcher(path, {
      method: "POST",
      headers,
      body: body ?? {},
      timeout: 15_000,
    })) as T;
    reportNetworkOnline();
    return res;
  } catch (err: unknown) {
    throw wrapApiError(err);
  }
}

export async function apiGet<T>(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    reportNetworkOffline();
    throw new ApiClientError("You are currently offline. Check your connection and try again.", {
      isOffline: true,
    });
  }
  const fetcher = await getFetcher();
  const headers = fetcher === $fetch ? await getFallbackAuthHeaders() : undefined;
  try {
    const res = (await fetcher(path, {
      method: "GET",
      headers,
      query,
      timeout: 15_000,
    })) as T;
    reportNetworkOnline();
    return res;
  } catch (err: unknown) {
    throw wrapApiError(err);
  }
}
