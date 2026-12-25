import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
import type { AuthPasskeySummaryDto } from "@dropnote/contracts";
import type { AuthActionResult } from "./authClient";

function normalizeError(
  err: unknown,
  fallback: string,
): { code?: string; message: string; status?: number } {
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

function createInstance() {
  const baseURL = typeof window !== "undefined" ? window.location.origin : "http://host.localhost:3000";
  return createAuthClient({
    baseURL,
    basePath: "/api/host-auth",
    plugins: [emailOTPClient(), passkeyClient()],
  });
}

let _hostClient: ReturnType<typeof createInstance> | undefined;

function client() {
  if (!_hostClient) _hostClient = createInstance();
  return _hostClient;
}

export const hostAuthClient = {
  async signUpWithPassword(input: {
    name: string;
    email: string;
    password: string;
    captchaToken?: string | null;
  }): Promise<AuthActionResult> {
    const headers: Record<string, string> = {};
    if (input.captchaToken) {
      headers["x-captcha-response"] = input.captchaToken;
    }
    const res = await client().signUp.email({
      name: input.name,
      email: input.email,
      password: input.password,
      ...(Object.keys(headers).length > 0 ? { fetchOptions: { headers } } : {}),
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not create host account.") };
    }
    return { data: res.data, error: null };
  },

  async signInWithPassword(input: {
    email: string;
    password: string;
  }): Promise<AuthActionResult> {
    const res = await client().signIn.email({
      email: input.email,
      password: input.password,
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Invalid email or password.") };
    }
    return { data: res.data, error: null };
  },

  async sendEmailOtp(input: {
    email: string;
    captchaToken?: string | null;
  }): Promise<AuthActionResult> {
    const headers: Record<string, string> = {};
    if (input.captchaToken) {
      headers["x-captcha-response"] = input.captchaToken;
    }
    const res = await client().emailOtp.sendVerificationOtp({
      email: input.email,
      type: "sign-in",
      ...(Object.keys(headers).length > 0 ? { fetchOptions: { headers } } : {}),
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
      return { data: null, error: normalizeError(res.error, "Host Passkey sign-in failed.") };
    }
    return { data: res.data, error: null };
  },

  async addPasskey(name?: string): Promise<AuthActionResult> {
    const customName = name?.trim();
    const res = await client().passkey.addPasskey({
      ...(customName ? { name: customName } : {}),
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not create Host Passkey.") };
    }
    return { data: res.data, error: null };
  },

  async listPasskeys(): Promise<AuthActionResult<AuthPasskeySummaryDto[]>> {
    const res = await client().passkey.listUserPasskeys();
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not load Host Passkeys.") };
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
      return { data: null, error: normalizeError(res.error, "Could not rename Host Passkey.") };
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
      return { data: null, error: normalizeError(res.error, "Could not remove Host Passkey.") };
    }
    return { data: res.data ?? { status: true }, error: null };
  },

  async signOut(): Promise<void> {
    await client().signOut();
  },
};
