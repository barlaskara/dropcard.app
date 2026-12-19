import { describe, expect, it } from "vitest";
import { extractChatIdFromUrl, matchesChatNotificationUrl } from "../notificationRouting";

const CHAT_A = "11111111-1111-4111-8111-111111111111";
const CHAT_B = "22222222-2222-4222-8222-222222222222";

describe("notificationRouting", () => {
  it("extracts UUID chatId from relative chat URLs ignoring query and hash", () => {
    expect(extractChatIdFromUrl(`/chat/${CHAT_A}`)).toBe(CHAT_A);
    expect(extractChatIdFromUrl(`/chat/${CHAT_A}?foo=1#bar`)).toBe(CHAT_A);
    expect(extractChatIdFromUrl(`https://dropnote.ch/chat/${CHAT_A}?src=push`)).toBe(CHAT_A);
  });

  it("returns null for non-chat paths, empty strings, and malformed values", () => {
    expect(extractChatIdFromUrl("/chats")).toBeNull();
    expect(extractChatIdFromUrl("/chat/not-a-uuid")).toBeNull();
    expect(extractChatIdFromUrl("")).toBeNull();
    expect(extractChatIdFromUrl(null)).toBeNull();
    expect(extractChatIdFromUrl(undefined)).toBeNull();
    expect(extractChatIdFromUrl("http://[::1")).toBeNull();
  });

  it("matches generic signals or the exact chatId", () => {
    expect(matchesChatNotificationUrl(CHAT_A, undefined)).toBe(true);
    expect(matchesChatNotificationUrl(CHAT_A, null)).toBe(true);
    expect(matchesChatNotificationUrl(CHAT_A, "")).toBe(true);
    expect(matchesChatNotificationUrl(CHAT_A, `/chat/${CHAT_A}`)).toBe(true);
    expect(matchesChatNotificationUrl(CHAT_A, `/chat/${CHAT_A.toUpperCase()}?x=1`)).toBe(true);
    expect(matchesChatNotificationUrl(CHAT_A, `/chat/${CHAT_B}`)).toBe(false);
    expect(matchesChatNotificationUrl(CHAT_A, "/chats")).toBe(false);
    expect(matchesChatNotificationUrl(CHAT_A, "http://[::1")).toBe(false);
  });
});
