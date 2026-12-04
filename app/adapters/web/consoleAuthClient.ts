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
  const baseURL =
    typeof window !== "undefined" ? window.location.origin : "http://console.localhost:3000";
  return createAuthClient({
    baseURL,
    basePath: "/api/console-auth",
    plugins: [emailOTPClient(), passkeyClient()],
  });
}

let _consoleClient: ReturnType<typeof createInstance> | undefined;

function client() {
  if (!_consoleClient) _consoleClient = createInstance();
  return _consoleClient;
}

export const consoleAuthClient = {
  async sendEmailOtp(input: { email: string }): Promise<AuthActionResult> {
    const res = await client().emailOtp.sendVerificationOtp({
      email: input.email,
      type: "sign-in",
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not send console code.") };
    }
    return { data: res.data ?? { success: true }, error: null };
  },

  async verifyEmailOtp(input: { email: string; otp: string }): Promise<AuthActionResult> {
    const res = await client().signIn.emailOtp({
      email: input.email,
      otp: input.otp,
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Invalid or expired console code.") };
    }
    return { data: res.data, error: null };
  },

  async signInWithPasskey(): Promise<AuthActionResult> {
    const res = await client().signIn.passkey();
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Console Passkey sign-in failed.") };
    }
    return { data: res.data, error: null };
  },

  async addPasskey(name?: string): Promise<AuthActionResult> {
    const res = await client().passkey.addPasskey({
      name: name ?? "Console Admin Passkey",
      authenticatorAttachment: "platform",
    });
    if (res.error) {
      return { data: null, error: normalizeError(res.error, "Could not enroll Console Passkey.") };
    }
    return { data: res.data, error: null };
  },

  async signOut(): Promise<void> {
    await client().signOut();
  },
};
