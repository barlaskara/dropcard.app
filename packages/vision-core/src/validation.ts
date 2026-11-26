import { CONFIG } from './config.ts';

export interface PayloadValidationResult {
  valid: boolean;
  kind: 'url' | 'text';
  cleaned: string;
  domain?: string;
  error?: string;
}

/**
 * Validates and sanitizes a URL or plain text payload for a DrawCode.
 * Strictly blocks javascript:, data:, file:, and unsafe schemes.
 */
export function validatePayload(input: string): PayloadValidationResult {
  const trimmed = input.trim();

  if (!trimmed) {
    return {
      valid: false,
      kind: 'text',
      cleaned: '',
      error: 'Payload cannot be empty.',
    };
  }

  // Check if it starts with unsafe schemes explicitly
  const lower = trimmed.toLowerCase();
  const dangerousSchemes = ['javascript:', 'data:', 'vbscript:', 'file:', 'blob:'];
  for (const scheme of dangerousSchemes) {
    if (lower.startsWith(scheme)) {
      return {
        valid: false,
        kind: 'text',
        cleaned: trimmed,
        error: `Unsafe scheme "${scheme}" is strictly forbidden for security.`,
      };
    }
  }

  // Check if it appears to be a URL
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    // Check if user typed "www.example.com" or "example.com/path" without scheme
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
      try {
        parsedUrl = new URL('https://' + trimmed);
      } catch {
        parsedUrl = null;
      }
    }
  }

  if (parsedUrl) {
    if (!CONFIG.ALLOWED_URL_PROTOCOLS.includes(parsedUrl.protocol as 'http:' | 'https:')) {
      return {
        valid: false,
        kind: 'url',
        cleaned: trimmed,
        error: `Only http:// and https:// URLs are allowed. Scheme "${parsedUrl.protocol}" is blocked.`,
      };
    }

    return {
      valid: true,
      kind: 'url',
      cleaned: parsedUrl.href,
      domain: parsedUrl.hostname,
    };
  }

  // Plain text validation
  if (trimmed.length > CONFIG.MAX_TEXT_LENGTH) {
    return {
      valid: false,
      kind: 'text',
      cleaned: trimmed,
      error: `Text is too long (maximum ${CONFIG.MAX_TEXT_LENGTH} characters).`,
    };
  }

  return {
    valid: true,
    kind: 'text',
    cleaned: trimmed,
  };
}

/**
 * Extracts a safe hostname or preview text for display on result cards.
 */
export function getSafeDisplayTarget(payload: string, kind: 'url' | 'text'): {
  label: string;
  sublabel?: string;
  isExternalUrl: boolean;
} {
  if (kind === 'url') {
    try {
      const url = new URL(payload);
      return {
        label: url.hostname,
        sublabel: url.pathname !== '/' ? url.pathname + url.search : undefined,
        isExternalUrl: true,
      };
    } catch {
      return {
        label: payload,
        isExternalUrl: false,
      };
    }
  }

  return {
    label: payload.length > 80 ? payload.slice(0, 77) + '...' : payload,
    isExternalUrl: false,
  };
}
