import { describe, expect, it } from "vitest";
import {
  isChunkLoadError,
  isExpiredOrMissingError,
  isNetworkOfflineError,
  isSessionExpiredError,
  isTimeoutError,
  sanitizeErrorMessage,
} from "../sanitize-error";

describe("sanitize-error classification", () => {
  it("never misclassifies 401/403 JWT expiry as an expired chat", () => {
    const jwtExpired401 = { statusCode: 401, statusMessage: "JWT expired" };
    expect(isSessionExpiredError(jwtExpired401)).toBe(true);
    expect(isExpiredOrMissingError(jwtExpired401)).toBe(false);

    const forbidden403 = { statusCode: 403, statusMessage: "This chat has expired" };
    expect(isExpiredOrMissingError(forbidden403)).toBe(false);

    const gone410 = { statusCode: 410, statusMessage: "Note expired" };
    expect(isExpiredOrMissingError(gone410)).toBe(true);
  });

  it("distinguishes timeout errors from offline errors", () => {
    const abortErr = Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
    expect(isTimeoutError(abortErr)).toBe(true);
    expect(isNetworkOfflineError(abortErr)).toBe(false);
    expect(sanitizeErrorMessage(abortErr)).toBe("The request timed out. Please try again.");

    const status408 = { statusCode: 408, statusMessage: "Request Timeout" };
    expect(isTimeoutError(status408)).toBe(true);
    expect(isNetworkOfflineError(status408)).toBe(false);
  });

  it("distinguishes dynamic chunk load failures from offline errors", () => {
    const chunkErr = new Error(
      "Failed to fetch dynamically imported module: https://dropnote.ch/_nuxt/chat.abc123.js",
    );
    expect(isChunkLoadError(chunkErr)).toBe(true);
    expect(isNetworkOfflineError(chunkErr)).toBe(false);
    expect(sanitizeErrorMessage(chunkErr)).toBe(
      "A new version of DropNote is available. Please reload.",
    );
  });
});
