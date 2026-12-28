import { describe, expect, it } from "vitest";
import {
  evaluateFeatureGatePolicy,
  isHostModeApiPath,
  isHostModeEnabledForEmail,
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

describe("isHostModeApiPath", () => {
  it("matches all 8 consumer host-mode mutation routes including query strings and trailing slashes", () => {
    expect(isHostModeApiPath("/api/spaces/create")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/toggle")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/delete")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/clear")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/settings")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/offer")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/offers/upsert?foo=bar")).toBe(true);
    expect(isHostModeApiPath("/api/spaces/offers/delete/")).toBe(true);
  });

  it("excludes visitor spaces routes, offer reads, feed moderation, and Host Portal routes", () => {
    expect(isHostModeApiPath("/api/spaces/checkin")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/checkout")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/lookup")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/nearby")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/peers")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/snapshot")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/wave")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/dm")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/redeem")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/offers/list")).toBe(false);
    expect(isHostModeApiPath("/api/spaces/feed/moderate")).toBe(false);
    expect(isHostModeApiPath("/api/host-portal/spaces/create")).toBe(false);
  });
});

describe("isRadarSpacesEnabledForEmail & evaluateFeatureGatePolicy", () => {
  it("denies anonymous and non-allowlisted users when radarSpacesEnabled is false", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: ["dev@gmail.com"],
      hostModeEnabled: false,
      hostModeAllowlistEmails: [],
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
      hostModeEnabled: false,
      hostModeAllowlistEmails: [],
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
      hostModeEnabled: true,
      hostModeAllowlistEmails: [],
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

  it("gates consumer Host Mode routes independently when radarSpacesEnabled is true and hostModeEnabled is false", () => {
    const config = {
      radarSpacesEnabled: true,
      radarSpacesAllowlistEmails: [],
      hostModeEnabled: false,
      hostModeAllowlistEmails: ["hostdev@gmail.com"],
    };

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/peers",
        email: "visitor@gmail.com",
        ...config,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/checkin",
        email: "visitor@gmail.com",
        ...config,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/create",
        email: "visitor@gmail.com",
        ...config,
      }),
    ).toEqual({
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Consumer Host Mode is currently disabled for this release.",
    });

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/offers/upsert",
        email: "visitor@gmail.com",
        ...config,
      }),
    ).toEqual({
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Consumer Host Mode is currently disabled for this release.",
    });

    expect(isHostModeEnabledForEmail("host.dev+qa@googlemail.com", config)).toBe(true);
    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/create",
        email: "host.dev+qa@googlemail.com",
        ...config,
      }),
    ).toEqual({ allowed: true });
  });

  it("requires Radar & Spaces to be enabled for consumer Host Mode even when hostModeEnabled is true", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: ["dev@gmail.com"],
      hostModeEnabled: true,
      hostModeAllowlistEmails: [],
    };

    expect(isHostModeEnabledForEmail("regular@gmail.com", config)).toBe(false);
    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/create",
        email: "regular@gmail.com",
        ...config,
      }),
    ).toEqual({
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Radar and Spaces are currently disabled for this release.",
    });

    expect(isHostModeEnabledForEmail("dev@gmail.com", config)).toBe(true);
    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/create",
        email: "dev@gmail.com",
        ...config,
      }),
    ).toEqual({ allowed: true });
  });

  it("always permits consumer host-mode routes when both flags are true", () => {
    const config = {
      radarSpacesEnabled: true,
      radarSpacesAllowlistEmails: [],
      hostModeEnabled: true,
      hostModeAllowlistEmails: [],
    };

    expect(
      evaluateFeatureGatePolicy({
        path: "/api/spaces/create",
        email: "anyone@icloud.com",
        ...config,
      }),
    ).toEqual({ allowed: true });
  });

  it("always permits non-spaces routes such as Host Portal, Console, and AirNotes", () => {
    const config = {
      radarSpacesEnabled: false,
      radarSpacesAllowlistEmails: [],
      hostModeEnabled: false,
      hostModeAllowlistEmails: [],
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
