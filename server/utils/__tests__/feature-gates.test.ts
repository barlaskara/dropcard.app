import { describe, expect, it } from "vitest";
import {
  evaluateFeatureGatePolicy,
  isRadarSpacesApiPath,
  isRadarSpacesEnabledForEmail,
} from "../feature-gates";

describe("isRadarSpacesApiPath", () => {
  it("matches consumer /api/spaces routes including subpaths and query strings", () => {
    expect(isRadarSpacesApiPath("/api/spaces")).toBe(true);
    expect(isRadarSpacesApiPath("/api/spaces/peers")).toBe(true);
    expect(isRadarSpacesApiPath("/api/spaces/nearby?foo=bar")).toBe(true);
    expect(isRadarSpacesApiPath("/api/spaces/feed/list")).toBe(true);
    expect(isRadarSpacesApiPath("/api/spaces/offers/upsert")).toBe(true);
  });

  it("excludes AirNotes, Host Portal, Admin Console, Sparks, and Chats routes", () => {
    expect(isRadarSpacesApiPath("/api/airnotes/nearby")).toBe(false);
    expect(isRadarSpacesApiPath("/api/host-portal/spaces/list")).toBe(false);
    expect(isRadarSpacesApiPath("/api/host-auth/session")).toBe(false);
    expect(isRadarSpacesApiPath("/api/console/spaces/list")).toBe(false);
    expect(isRadarSpacesApiPath("/api/console-auth/session")).toBe(false);
    expect(isRadarSpacesApiPath("/api/sparks/create")).toBe(false);
    expect(isRadarSpacesApiPath("/api/chats/list")).toBe(false);
    expect(isRadarSpacesApiPath("/api/auth/session")).toBe(false);
  });
});

describe("isRadarSpacesEnabledForEmail & evaluateFeatureGatePolicy", () => {
  it("denies anonymous and non-allowlisted users when radarSpacesEnabled is false", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: ["dev@gmail.com"],
    };

    expect(isRadarSpacesEnabledForEmail(null, config)).toBe(false);
    expect(isRadarSpacesEnabledForEmail(undefined, config)).toBe(false);
    expect(isRadarSpacesEnabledForEmail("regular.user@gmail.com", config)).toBe(false);

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/peers",
        email: null,
        ...config,
      }),
    ).toEqual({
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Radar and Spaces are currently disabled for this release.",
    });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/nearby",
        email: "regular.user@gmail.com",
        ...config,
      }),
    ).toEqual({
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Radar and Spaces are currently disabled for this release.",
    });
  });

  it("allows allowlisted dev emails with Gmail dot/+tag and custom domain normalization", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: ["devuser@gmail.com", "founder@dropnote.ch"],
    };

    expect(isRadarSpacesEnabledForEmail("DevUser@gmail.com", config)).toBe(true);
    expect(isRadarSpacesEnabledForEmail("dev.user+test@googlemail.com", config)).toBe(true);
    expect(isRadarSpacesEnabledForEmail("founder+qa@dropnote.ch", config)).toBe(true);

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/checkin",
        email: "dev.user+local@gmail.com",
        ...config,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/feed/post",
        email: "founder@dropnote.ch",
        ...config,
      }),
    ).toEqual({ allowed: true });
  });

  it("allows all users when radarSpacesEnabled is true", () => {
    const config = {
      radarSpacesEnabled: true,
      radarSpacesAllowlistEmails: [],
    };

    expect(isRadarSpacesEnabledForEmail(null, config)).toBe(true);
    expect(isRadarSpacesEnabledForEmail("anyone@icloud.com", config)).toBe(true);
    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/peers",
        email: null,
        ...config,
      }),
    ).toEqual({ allowed: true });
  });

  it("always permits non-spaces routes such as Host Portal, Console, and AirNotes", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: [],
    };

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/host-portal/spaces/create",
        email: null,
        ...config,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/console/spaces/list",
        email: null,
        ...config,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/airnotes/nearby",
        email: null,
        ...config,
      }),
    ).toEqual({ allowed: true });
  });
});
