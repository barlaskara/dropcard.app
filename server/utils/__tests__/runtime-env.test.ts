import { describe, expect, it } from "vitest";
import { resolveDropNoteRuntimeEnv } from "../runtime-env";

describe("resolveDropNoteRuntimeEnv", () => {
  it("defaults to localhost configuration in development mode", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "development",
    });

    expect(resolved.mode).toBe("local");
    expect(resolved.isProduction).toBe(false);
    expect(resolved.betterAuthUrl).toBe("http://localhost:3000");
    expect(resolved.webauthnRpId).toBe("localhost");
    expect(resolved.webauthnOrigins).toEqual([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]);
    expect(resolved.turnstileAllowedHostnames).toEqual(["localhost", "127.0.0.1"]);
    expect(resolved.emailProvider).toBe("");
    expect(resolved.useSecureCookies).toBe(false);
  });

  it("defaults to dropnote.ch production configuration when NODE_ENV=production", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
    });

    expect(resolved.mode).toBe("production");
    expect(resolved.isProduction).toBe(true);
    expect(resolved.betterAuthUrl).toBe("https://dropnote.ch");
    expect(resolved.webauthnRpId).toBe("dropnote.ch");
    expect(resolved.webauthnOrigins).toEqual([
      "https://dropnote.ch",
      "https://www.dropnote.ch",
    ]);
    expect(resolved.turnstileAllowedHostnames).toEqual(["dropnote.ch", "www.dropnote.ch"]);
    expect(resolved.emailProvider).toBe("");
    expect(resolved.useSecureCookies).toBe(true);
  });

  it("allows DROPNOTE_ENV=local to override NODE_ENV=production for local preview", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      DROPNOTE_ENV: "local",
    });

    expect(resolved.mode).toBe("local");
    expect(resolved.isProduction).toBe(false);
    expect(resolved.betterAuthUrl).toBe("http://localhost:3000");
    expect(resolved.webauthnRpId).toBe("localhost");
    expect(resolved.turnstileAllowedHostnames).toEqual(["localhost", "127.0.0.1"]);
    expect(resolved.emailProvider).toBe("");
    expect(resolved.useSecureCookies).toBe(false);
  });

  it("selects *_LOCAL or *_PROD overrides from a single env file without collision", () => {
    const sharedEnv = {
      BETTER_AUTH_URL_LOCAL: "http://localhost:3000/",
      BETTER_AUTH_URL_PROD: "https://dropnote.ch/",
      WEBAUTHN_RP_ID_LOCAL: "localhost",
      WEBAUTHN_RP_ID_PROD: "dropnote.ch",
      WEBAUTHN_ORIGINS_LOCAL: "http://localhost:3000",
      WEBAUTHN_ORIGINS_PROD: "https://dropnote.ch, https://www.dropnote.ch",
      TURNSTILE_HOSTNAMES_LOCAL: "localhost,127.0.0.1",
      TURNSTILE_HOSTNAMES_PROD: "dropnote.ch,www.dropnote.ch",
      EMAIL_PROVIDER_LOCAL: "console",
      EMAIL_PROVIDER_PROD: "smtp",
    };

    const localResolved = resolveDropNoteRuntimeEnv({
      ...sharedEnv,
      NODE_ENV: "development",
    });
    expect(localResolved.betterAuthUrl).toBe("http://localhost:3000");
    expect(localResolved.webauthnRpId).toBe("localhost");
    expect(localResolved.webauthnOrigins).toEqual(["http://localhost:3000"]);
    expect(localResolved.turnstileAllowedHostnames).toEqual(["localhost", "127.0.0.1"]);
    expect(localResolved.emailProvider).toBe("console");
    expect(localResolved.useSecureCookies).toBe(false);

    const prodResolved = resolveDropNoteRuntimeEnv({
      ...sharedEnv,
      NODE_ENV: "production",
    });
    expect(prodResolved.betterAuthUrl).toBe("https://dropnote.ch");
    expect(prodResolved.webauthnRpId).toBe("dropnote.ch");
    expect(prodResolved.webauthnOrigins).toEqual([
      "https://dropnote.ch",
      "https://www.dropnote.ch",
    ]);
    expect(prodResolved.turnstileAllowedHostnames).toEqual(["dropnote.ch", "www.dropnote.ch"]);
    expect(prodResolved.emailProvider).toBe("smtp");
    expect(prodResolved.useSecureCookies).toBe(true);
  });

  it("strips localhost and 127.0.0.1 from turnstileAllowedHostnames in production", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      TURNSTILE_HOSTNAMES: "localhost, 127.0.0.1, dropnote.ch, https://www.dropnote.ch/",
    });

    expect(resolved.turnstileAllowedHostnames).toEqual(["dropnote.ch", "www.dropnote.ch"]);
  });

  it("pairs apex and www HTTPS sibling origins when only apex is configured", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      BETTER_AUTH_URL_PROD: "https://dropnote.ch",
      WEBAUTHN_ORIGINS_PROD: "https://dropnote.ch",
    });

    expect(resolved.webauthnOrigins).toEqual([
      "https://dropnote.ch",
      "https://www.dropnote.ch",
    ]);
    expect(resolved.turnstileAllowedHostnames).toEqual(["dropnote.ch", "www.dropnote.ch"]);
  });

  it("pairs www and apex HTTPS sibling origins when only www is configured", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      BETTER_AUTH_URL_PROD: "https://www.dropnote.ch",
      WEBAUTHN_ORIGINS_PROD: "https://www.dropnote.ch",
    });

    expect(resolved.webauthnOrigins).toEqual([
      "https://www.dropnote.ch",
      "https://dropnote.ch",
    ]);
    expect(resolved.turnstileAllowedHostnames).toEqual(["www.dropnote.ch", "dropnote.ch"]);
  });

  it("falls back to single shared env keys when *_LOCAL and *_PROD are absent", () => {
    const resolved = resolveDropNoteRuntimeEnv({
      NODE_ENV: "development",
      BETTER_AUTH_URL: "http://localhost:4100/",
      WEBAUTHN_RP_ID: "localhost",
      WEBAUTHN_ORIGINS: "http://localhost:4100",
      EMAIL_PROVIDER: "smtp",
    });

    expect(resolved.betterAuthUrl).toBe("http://localhost:4100");
    expect(resolved.webauthnRpId).toBe("localhost");
    expect(resolved.webauthnOrigins).toEqual(["http://localhost:4100"]);
    expect(resolved.turnstileAllowedHostnames).toEqual(["localhost", "127.0.0.1"]);
    expect(resolved.emailProvider).toBe("smtp");
    expect(resolved.useSecureCookies).toBe(false);
    expect(resolved.trustProxy).toBe(false);
  });

  it("resolves trustProxy defaults by environment and honors explicit TRUST_PROXY overrides", () => {
    expect(resolveDropNoteRuntimeEnv({ NODE_ENV: "development" }).trustProxy).toBe(false);
    expect(resolveDropNoteRuntimeEnv({ NODE_ENV: "production" }).trustProxy).toBe(true);
    expect(
      resolveDropNoteRuntimeEnv({ NODE_ENV: "development", TRUST_PROXY: "true" }).trustProxy,
    ).toBe(true);
    expect(
      resolveDropNoteRuntimeEnv({ NODE_ENV: "production", TRUST_PROXY: "false" }).trustProxy,
    ).toBe(false);
  });

  it("resolves host and console subdomain URLs and isolated WebAuthn RP IDs", () => {
    const local = resolveDropNoteRuntimeEnv({ NODE_ENV: "development" });
    expect(local.hostAuthUrl).toBe("http://host.localhost:3000");
    expect(local.hostWebauthnRpId).toBe("host.localhost");
    expect(local.hostTurnstileAllowedHostnames).toContain("host.localhost");
    expect(local.consoleAuthUrl).toBe("http://console.localhost:3000");
    expect(local.consoleWebauthnRpId).toBe("console.localhost");

    const prod = resolveDropNoteRuntimeEnv({ NODE_ENV: "production" });
    expect(prod.hostAuthUrl).toBe("https://host.dropnote.ch");
    expect(prod.hostWebauthnRpId).toBe("host.dropnote.ch");
    expect(prod.hostTurnstileAllowedHostnames).toContain("host.dropnote.ch");
    expect(prod.hostTurnstileAllowedHostnames).not.toContain("host.localhost");
    expect(prod.consoleAuthUrl).toBe("https://console.dropnote.ch");
    expect(prod.consoleWebauthnRpId).toBe("console.dropnote.ch");
  });

  it("defaults radarSpacesEnabled to false and resolves dev allowlist emails", () => {
    const defaults = resolveDropNoteRuntimeEnv({ NODE_ENV: "production" });
    expect(defaults.radarSpacesEnabled).toBe(false);
    expect(defaults.radarSpacesAllowlistEmails).toEqual([]);

    const localDefaults = resolveDropNoteRuntimeEnv({ NODE_ENV: "development" });
    expect(localDefaults.radarSpacesEnabled).toBe(false);

    const enabled = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      RADAR_SPACES_ENABLED_LOCAL: "false",
      RADAR_SPACES_ENABLED_PROD: "true",
      RADAR_SPACES_ALLOWLIST_EMAILS: " Dev@Gmail.com , founder@dropnote.ch ",
    });
    expect(enabled.radarSpacesEnabled).toBe(true);
    expect(enabled.radarSpacesAllowlistEmails).toEqual(["dev@gmail.com", "founder@dropnote.ch"]);
  });

  it("defaults hostModeEnabled to false and resolves _LOCAL/_PROD and allowlist overrides", () => {
    const prodDefaults = resolveDropNoteRuntimeEnv({ NODE_ENV: "production" });
    expect(prodDefaults.hostModeEnabled).toBe(false);
    expect(prodDefaults.hostModeAllowlistEmails).toEqual([]);

    const localDefaults = resolveDropNoteRuntimeEnv({ NODE_ENV: "development" });
    expect(localDefaults.hostModeEnabled).toBe(false);
    expect(localDefaults.hostModeAllowlistEmails).toEqual([]);

    const fallbackEnabled = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      HOST_MODE_ENABLED: "1",
      HOST_MODE_ALLOWLIST_EMAILS: " Host@Gmail.com , owner@dropnote.ch ",
    });
    expect(fallbackEnabled.hostModeEnabled).toBe(true);
    expect(fallbackEnabled.hostModeAllowlistEmails).toEqual([
      "host@gmail.com",
      "owner@dropnote.ch",
    ]);

    const localOverride = resolveDropNoteRuntimeEnv({
      NODE_ENV: "development",
      HOST_MODE_ENABLED_LOCAL: "true",
      HOST_MODE_ENABLED_PROD: "false",
    });
    expect(localOverride.hostModeEnabled).toBe(true);

    const prodOverride = resolveDropNoteRuntimeEnv({
      NODE_ENV: "production",
      HOST_MODE_ENABLED_LOCAL: "true",
      HOST_MODE_ENABLED_PROD: "false",
    });
    expect(prodOverride.hostModeEnabled).toBe(false);
  });
});
