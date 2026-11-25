import { supabase } from "./supabase";
import {
  ApiClientError,
  getErrorStatusCode,
  isExpiredOrMissingError,
  isNetworkOfflineError,
  isSessionExpiredError,
  sanitizeErrorMessage,
} from "./sanitize-error";
import { getActiveNuxtApp } from "./nuxt-context";
import { reportNetworkOffline, reportNetworkOnline } from "~/composables/useOnlineStatus";

function wrapApiError(err: unknown): ApiClientError {
  const statusCode = getErrorStatusCode(err);
  const isOffline = isNetworkOfflineError(err);
  const isExpired = !isOffline && isExpiredOrMissingError(err);
  const isSessionExpired = !isOffline && isSessionExpiredError(err);

  if (isOffline) {
    reportNetworkOffline();
  }

  const safeMessage = sanitizeErrorMessage(err, "Could not complete this request. Please try again.");
  return new ApiClientError(safeMessage, {
    statusCode,
    isOffline,
    isExpired,
    isSessionExpired,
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
    })) as T;
    reportNetworkOnline();
    return res;
  } catch (err: unknown) {
    throw wrapApiError(err);
  }
}
