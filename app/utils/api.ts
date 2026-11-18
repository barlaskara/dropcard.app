import { supabase } from "./supabase";

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === "undefined") return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // ignore
  }
  return {};
}

export async function apiPost<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  try {
    return await $fetch<T>(path, {
      method: "POST",
      headers,
      body: body ?? {},
    });
  } catch (err: any) {
    const msg =
      err?.data?.statusMessage ||
      err?.data?.message ||
      err?.statusMessage ||
      err?.message ||
      "Request failed";
    throw new Error(msg);
  }
}

export async function apiGet<T>(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const headers = await getAuthHeaders();
  try {
    return await $fetch<T>(path, {
      method: "GET",
      headers,
      query,
    });
  } catch (err: any) {
    const msg =
      err?.data?.statusMessage ||
      err?.data?.message ||
      err?.statusMessage ||
      err?.message ||
      "Request failed";
    throw new Error(msg);
  }
}
