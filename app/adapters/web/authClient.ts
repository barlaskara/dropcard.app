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

  async signInWithPasskey(): Promise<AuthActionResult> {
    const res = await client().signIn.passkey();
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Passkey sign-in failed.") };
    }
    return { data: res.data, error: null };
  },

  async addPasskey(input?: { name?: string }): Promise<AuthActionResult> {
    const res = await client().passkey.addPasskey({
      name: input?.name,
      authenticatorAttachment: "platform",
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
      })),
      error: null,
    };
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
