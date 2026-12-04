import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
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
    const res = await client().passkey.addPasskey({
      name: name ?? "Venue Host Passkey",
      authenticatorAttachment: "platform",
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not create Host Passkey.") };
    }
    return { data: res.data, error: null };
  },

  async signOut(): Promise<void> {
    await client().signOut();
  },
};
