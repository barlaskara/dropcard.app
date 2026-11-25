import { safeRandomUUID } from "./uuid";

/**
 * Anonymous browser identity for Matchbox.
 * Persisted in localStorage so closing/reopening the tab keeps the user in the same chat.
 */
const STORAGE_KEY = "matchbox.anon_token";
let anonDisabled = false;

export function setAnonIdentityDisabled(disabled: boolean): void {
  anonDisabled = disabled;
  if (disabled) {
    clearAnonToken();
  }
}

export function isAnonIdentityDisabled(): boolean {
  return anonDisabled;
}

export function getAnonToken(): string {
  if (typeof window === "undefined") return "";
  if (anonDisabled) {
    clearAnonToken();
    return "";
  }
  try {
    let token = window.localStorage.getItem(STORAGE_KEY);
    if (!token) {
      token = safeRandomUUID() + "." + safeRandomUUID();
      window.localStorage.setItem(STORAGE_KEY, token);
    }
    return token;
  } catch {
    return "";
  }
}

export function clearAnonToken() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
