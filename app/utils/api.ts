import { supabase } from "./supabase";

function extractErrorMessage(err: any): string {
  return (
    err?.data?.statusMessage ||
    err?.data?.message ||
    err?.statusMessage ||
    err?.message ||
    "Request failed"
  );
}

async function getFetcher() {
  try {
    const nuxtApp = useNuxtApp();
    if (nuxtApp?.$api) return nuxtApp.$api;
  } catch {
    // outside Nuxt setup context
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
  const fetcher = await getFetcher();
  const headers = fetcher === $fetch ? await getFallbackAuthHeaders() : undefined;
  try {
    return (await fetcher(path, {
      method: "POST",
      headers,
      body: body ?? {},
    })) as T;
  } catch (err: any) {
    throw new Error(extractErrorMessage(err));
  }
}

export async function apiGet<T>(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const fetcher = await getFetcher();
  const headers = fetcher === $fetch ? await getFallbackAuthHeaders() : undefined;
  try {
    return (await fetcher(path, {
      method: "GET",
      headers,
      query,
    })) as T;
  } catch (err: any) {
    throw new Error(extractErrorMessage(err));
  }
}
