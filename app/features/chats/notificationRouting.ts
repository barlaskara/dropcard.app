const CHAT_PATH_RE = /^\/chat\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Extracts the UUID chatId from a relative or same-origin `/chat/<uuid>` URL,
 * ignoring query string and hash fragments.
 */
export function extractChatIdFromUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed, "https://dropnote.local");
    const match = CHAT_PATH_RE.exec(parsed.pathname);
    return match ? match[1]! : null;
  } catch {
    return null;
  }
}

/**
 * Returns true if a push/notification signal URL is absent (generic wakeup)
 * or targets the given chatId.
 */
export function matchesChatNotificationUrl(chatId: string, url?: string | null): boolean {
  if (!url || typeof url !== "string" || !url.trim()) return true;
  const targetChatId = extractChatIdFromUrl(url);
  if (!targetChatId) return false;
  return targetChatId.toLowerCase() === chatId.toLowerCase();
}
