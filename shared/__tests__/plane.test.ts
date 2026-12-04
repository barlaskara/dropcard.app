import { describe, expect, it } from "vitest";
import { buildPlaneUrl, resolvePlaneFromHostname } from "../plane";

describe("shared/plane", () => {
  it("resolves consumer, host, and console planes from localhost, .test, and production hostnames", () => {
    expect(resolvePlaneFromHostname("localhost:3000")).toBe("consumer");
    expect(resolvePlaneFromHostname("127.0.0.1:3000")).toBe("consumer");
    expect(resolvePlaneFromHostname("dropnote.ch")).toBe("consumer");
    expect(resolvePlaneFromHostname("www.dropnote.ch")).toBe("consumer");

    expect(resolvePlaneFromHostname("host.localhost:3000")).toBe("host");
    expect(resolvePlaneFromHostname("host.dropnote.test")).toBe("host");
    expect(resolvePlaneFromHostname("host.dropnote.ch")).toBe("host");

    expect(resolvePlaneFromHostname("console.localhost:3000")).toBe("console");
    expect(resolvePlaneFromHostname("console.dropnote.test")).toBe("console");
    expect(resolvePlaneFromHostname("console.dropnote.ch")).toBe("console");
  });

  it("builds sibling cross-plane URLs preserving protocol and port", () => {
    expect(buildPlaneUrl("host", "http://localhost:3000", "/portal")).toBe(
      "http://host.localhost:3000/portal",
    );
    expect(buildPlaneUrl("console", "http://host.localhost:3000", "/console")).toBe(
      "http://console.localhost:3000/console",
    );
    expect(buildPlaneUrl("host", "https://www.dropnote.ch", "/portal")).toBe(
      "https://host.dropnote.ch/portal",
    );
    expect(buildPlaneUrl("consumer", "https://console.dropnote.ch", "/radar")).toBe(
      "https://dropnote.ch/radar",
    );
  });
});
