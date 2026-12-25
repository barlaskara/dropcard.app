import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
import type { AuthPasskeySummaryDto } from "@dropnote/contracts";

function getAuthClientInstance() {
  const baseURL = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  return createAuthClient({
    baseURL,
    basePath: "/api/auth",
    plugins: [emailOTPClient(), passkeyClient()],
  });
}

let _client: ReturnType<typeof getAuthClientInstance> | undefined;

function client() {
  if (!_client) _client = getAuthClientInstance();
  return _client;
}

const PASSKEY_DEVICE_STORAGE_PREFIX = "dropnote.passkey_device.v1:";

export interface DevicePasskeyState {
  present: boolean;
  passkeyId: string | null;
}

export function getDevicePasskeyState(userId: string): DevicePasskeyState {
  if (typeof window === "undefined" || !userId) {
    return { present: false, passkeyId: null };
  }
  try {
    const raw = window.localStorage.getItem(`${PASSKEY_DEVICE_STORAGE_PREFIX}${userId}`);
    if (!raw) return { present: false, passkeyId: null };
    const parsed = JSON.parse(raw) as { present?: unknown; passkeyId?: unknown } | null;
    if (parsed && parsed.present === true) {
      return {
        present: true,
        passkeyId: typeof parsed.passkeyId === "string" && parsed.passkeyId ? parsed.passkeyId : null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { present: false, passkeyId: null };
}

export function markDevicePasskeyPresent(userId: string, passkeyId?: string | null): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const existing = getDevicePasskeyState(userId);
    const resolvedId =
      typeof passkeyId === "string" && passkeyId.trim() ? passkeyId.trim() : existing.passkeyId;
    window.localStorage.setItem(
      `${PASSKEY_DEVICE_STORAGE_PREFIX}${userId}`,
      JSON.stringify({ present: true, passkeyId: resolvedId ?? null }),
    );
  } catch {
    // ignore storage errors
  }
}

export function clearDevicePasskeyPresent(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.removeItem(`${PASSKEY_DEVICE_STORAGE_PREFIX}${userId}`);
  } catch {
    // ignore storage errors
  }
}

export function extractPasskeyIdFromResult(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (typeof record.id === "string" && record.id.trim()) {
    return record.id.trim();
  }
  const nested = record.passkey;
  if (nested && typeof nested === "object") {
    const nestedId = (nested as Record<string, unknown>).id;
    if (typeof nestedId === "string" && nestedId.trim()) {
      return nestedId.trim();
    }
  }
  return null;
}

export function isAlreadyRegisteredPasskeyError(err: unknown): boolean {
  const parts: string[] = [];
  if (typeof err === "string") {
    parts.push(err);
  } else if (err && typeof err === "object") {
    const obj = err as { code?: unknown; name?: unknown; message?: unknown };
    if (typeof obj.code === "string") parts.push(obj.code);
    if (typeof obj.name === "string") parts.push(obj.name);
    if (typeof obj.message === "string") parts.push(obj.message);
  }
  const combined = parts.join(" ").toLowerCase();
  return (
    combined.includes("invalidstateerror") ||
    combined.includes("previously_registered") ||
    combined.includes("previously registered") ||
    combined.includes("already registered") ||
    combined.includes("excludecredentials")
  );
}

export type PasskeyLoginStage = "preparing" | "biometric" | "verifying" | "syncing";

export interface AuthActionResult<T = unknown> {
  data: T | null;
  error: {
    code?: string;
    message: string;
    status?: number;
  } | null;
}

function normalizeError(err: unknown, fallback: string): { code?: string; message: string; status?: number } {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; message?: unknown; status?: unknown };
    return {
      code: typeof e.code === "string" ? e.code : undefined,
      message: typeof e.message === "string" && e.message.trim() ? e.message : fallback,
      status: typeof e.status === "number" ? e.status : undefined,
    };
  }
  return { message: fallback };
}

export const authClient = {
  async sendEmailOtp(input: { email: string; captchaToken?: string | null }): Promise<AuthActionResult<{ success: boolean }>> {
    const headers: Record<string, string> = {};
    if (input.captchaToken) {
      headers["x-captcha-response"] = input.captchaToken;
    }
    const res = await client().emailOtp.sendVerificationOtp({
      email: input.email,
      type: "sign-in",
      fetchOptions: Object.keys(headers).length > 0 ? { headers } : undefined,
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not send verification code.") };
    }
    return { data: res.data ?? { success: true }, error: null };
  },

  async verifyEmailOtp(input: { email: string; otp: string }): Promise<AuthActionResult> {
    const res = await client().signIn.emailOtp({
      email: input.email,
      otp: input.otp,
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Invalid or expired verification code.") };
    }
    return { data: res.data, error: null };
  },

  async signInWithPasskey(options?: {
    onStage?: (stage: PasskeyLoginStage) => void;
  }): Promise<AuthActionResult> {
    const onStage = options?.onStage;
    onStage?.("preparing");

    let biometricTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      onStage?.("biometric");
    }, 280);
    let verifyingTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      onStage?.("verifying");
    }, 1800);

    try {
      const res = await client().signIn.passkey();
      if (res.error) {
        return { data: null, error: normalizeError(res.error, "Passkey sign-in failed.") };
      }
      onStage?.("syncing");
      return { data: res.data, error: null };
    } finally {
      if (biometricTimer) {
        clearTimeout(biometricTimer);
        biometricTimer = null;
      }
      if (verifyingTimer) {
        clearTimeout(verifyingTimer);
        verifyingTimer = null;
      }
    }
  },

  async addPasskey(input?: { name?: string }): Promise<AuthActionResult> {
    const customName = input?.name?.trim();
    const res = await client().passkey.addPasskey({
      ...(customName ? { name: customName } : {}),
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not create Passkey on this device.") };
    }
    return { data: res.data, error: null };
  },

  async listPasskeys(): Promise<AuthActionResult<AuthPasskeySummaryDto[]>> {
    const res = await client().passkey.listUserPasskeys();
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not load passkeys.") };
    }
    const items = Array.isArray(res.data) ? res.data : [];
    return {
      data: items.map((p) => ({
        id: String(p.id),
        name: typeof p.name === "string" && p.name.trim() ? p.name : null,
        deviceType: typeof p.deviceType === "string" ? p.deviceType : "multiDevice",
        backedUp: Boolean(p.backedUp),
        createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
        aaguid: typeof p.aaguid === "string" && p.aaguid.trim() ? p.aaguid : null,
      })),
      error: null,
    };
  },

  async updatePasskey(
    id: string,
    name: string,
  ): Promise<AuthActionResult<{ passkey?: AuthPasskeySummaryDto }>> {
    const res = await client().passkey.updatePasskey({ id, name: name.trim() });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not rename passkey.") };
    }
    const raw = (res.data as { passkey?: Record<string, unknown> } | null)?.passkey;
    const passkey: AuthPasskeySummaryDto | undefined = raw
      ? {
          id: String(raw.id),
          name: typeof raw.name === "string" && raw.name.trim() ? raw.name : null,
          deviceType: typeof raw.deviceType === "string" ? raw.deviceType : "multiDevice",
          backedUp: Boolean(raw.backedUp),
          createdAt: raw.createdAt ? new Date(String(raw.createdAt)).toISOString() : null,
          aaguid: typeof raw.aaguid === "string" && raw.aaguid.trim() ? raw.aaguid : null,
        }
      : undefined;
    return { data: { passkey }, error: null };
  },

  async deletePasskey(id: string): Promise<AuthActionResult<{ status: boolean }>> {
    const res = await client().passkey.deletePasskey({ id });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not remove passkey.") };
    }
    return { data: res.data ?? { status: true }, error: null };
  },

  async signOut(): Promise<void> {
    await client().signOut();
  },
};

export function isWebAuthnPasskeySupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";
}

export async function isPlatformPasskeyAvailable(): Promise<boolean> {
  if (typeof window === "undefined" || typeof window.PublicKeyCredential === "undefined") {
    return false;
  }
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}
