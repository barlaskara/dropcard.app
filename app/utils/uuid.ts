/**
 * Zero-dependency RFC 4122 v4 UUID generator and globalThis.crypto.randomUUID polyfill.
 *
 * Supported environments:
 * - Modern browsers with native crypto.randomUUID
 * - Older iOS Safari (< 15.4) and non-HTTPS insecure contexts with crypto.getRandomValues
 * - Environments without WebCrypto (graceful Math.random fallback)
 */

export type UUID = `${string}-${string}-${string}-${string}-${string}`;

export function generateUuidV4(): UUID {
  const g = typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : typeof self !== "undefined"
        ? self
        : null;

  const cryptoObj = g && (g.crypto || (g as unknown as { msCrypto?: Crypto }).msCrypto);

  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);

    // RFC 4122 v4: set version to 0100 (4) and variant to 10xx
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;

    const hex: string[] = [];
    for (let i = 0; i < 16; i++) {
      const h = bytes[i]!.toString(16);
      hex.push(h.length === 1 ? "0" + h : h);
    }

    return (
      hex[0]! + hex[1]! + hex[2]! + hex[3]! + "-" +
      hex[4]! + hex[5]! + "-" +
      hex[6]! + hex[7]! + "-" +
      hex[8]! + hex[9]! + "-" +
      hex[10]! + hex[11]! + hex[12]! + hex[13]! + hex[14]! + hex[15]!
    ) as UUID;
  }

  // Fallback for environments lacking crypto.getRandomValues
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  }) as UUID;
}

/**
 * Installs the polyfill on globalThis.crypto and window.crypto if randomUUID is missing.
 */
export function ensureUuidPolyfill(): void {
  try {
    const g = typeof globalThis !== "undefined"
      ? globalThis
      : typeof window !== "undefined"
        ? window
        : typeof self !== "undefined"
          ? self
          : null;

    if (!g) return;

    if (!g.crypto) {
      try {
        (g as { crypto?: unknown }).crypto =
          (typeof window !== "undefined" && (window.crypto || (window as unknown as { msCrypto?: Crypto }).msCrypto)) || {};
      } catch {
        // Ignored
      }
    }

    const c = g.crypto as (Crypto & { randomUUID?: () => UUID }) | undefined;

    if (c && typeof c.randomUUID !== "function") {
      try {
        c.randomUUID = generateUuidV4;
      } catch {
        try {
          Object.defineProperty(c, "randomUUID", {
            value: generateUuidV4,
            writable: true,
            configurable: true,
            enumerable: true,
          });
        } catch {
          // Ignored
        }
      }
    }

    // In WebKit / older Safari, window.crypto may be an instance of Crypto where prototype extension is needed
    const cryptoClass = (g as { Crypto?: { prototype?: { randomUUID?: () => UUID } } }).Crypto;
    if (cryptoClass && cryptoClass.prototype && typeof cryptoClass.prototype.randomUUID !== "function") {
      try {
        cryptoClass.prototype.randomUUID = generateUuidV4;
      } catch {
        try {
          Object.defineProperty(cryptoClass.prototype, "randomUUID", {
            value: generateUuidV4,
            writable: true,
            configurable: true,
            enumerable: true,
          });
        } catch {
          // Ignored
        }
      }
    }
  } catch {
    // Fail-safe
  }
}

/**
 * Safe randomUUID that will never throw TypeError even if crypto.randomUUID is missing.
 */
export function safeRandomUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      // Fall through to polyfill generator if call fails
    }
  }
  return generateUuidV4();
}
