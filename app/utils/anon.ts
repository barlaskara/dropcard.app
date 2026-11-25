import { safeRandomUUID } from "./uuid";

/**
 * Anonymous browser identity for Matchbox.
 * Persisted in localStorage so closing/reopening the tab keeps the user in the same chat.
 */
const STORAGE_KEY = "matchbox.anon_token";

export function getAnonToken(): string {
  if (typeof window === "undefined") return "";
  let token = window.localStorage.getItem(STORAGE_KEY);
  if (!token) {
    token = safeRandomUUID() + "." + safeRandomUUID();
    window.localStorage.setItem(STORAGE_KEY, token);
  }
  return token;
}

export function clearAnonToken() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
