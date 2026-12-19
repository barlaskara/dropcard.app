import { describe, expect, it } from "vitest";
import { resolveAutoScrollAction } from "../chatScrollPolicy";

describe("resolveAutoScrollAction", () => {
  it("returns none when message list is empty", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 0,
        prevCount: 0,
        latestKey: null,
        prevLatestKey: null,
        isPrepending: false,
        shouldStickToBottom: true,
        isInputFocused: true,
      }),
    ).toBe("none");
  });

  it("snaps auto to bottom on initial hydration", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 25,
        prevCount: 0,
        latestKey: "msg:m-25",
        prevLatestKey: null,
        isPrepending: false,
        shouldStickToBottom: false,
        isInputFocused: false,
      }),
    ).toBe("auto");
  });

  it("snaps auto to bottom when switching to another chat with cached messages", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-2",
        prevChatId: "chat-1",
        count: 10,
        prevCount: 25,
        latestKey: "msg:b-10",
        prevLatestKey: "msg:m-25",
        isPrepending: false,
        shouldStickToBottom: false,
        isInputFocused: false,
      }),
    ).toBe("auto");
  });

  it("does not scroll when prepending older messages even if stuck to bottom or focused", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 120,
        prevCount: 100,
        latestKey: "msg:m-100",
        prevLatestKey: "msg:m-100",
        isPrepending: true,
        shouldStickToBottom: true,
        isInputFocused: true,
      }),
    ).toBe("none");

    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 120,
        prevCount: 100,
        latestKey: "msg:m-100",
        prevLatestKey: "msg:m-100",
        isPrepending: false,
        shouldStickToBottom: true,
        isInputFocused: true,
      }),
    ).toBe("none");
  });

  it("does not scroll if isPrepending is true even when latestKey changes", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 121,
        prevCount: 100,
        latestKey: "msg:m-101",
        prevLatestKey: "msg:m-100",
        isPrepending: true,
        shouldStickToBottom: true,
        isInputFocused: true,
      }),
    ).toBe("none");
  });

  it("smooth-scrolls when a new message or outbox item is appended while at bottom or focused", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 26,
        prevCount: 25,
        latestKey: "msg:m-26",
        prevLatestKey: "msg:m-25",
        isPrepending: false,
        shouldStickToBottom: true,
        isInputFocused: false,
      }),
    ).toBe("smooth");

    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 26,
        prevCount: 25,
        latestKey: "outbox:tmp-1",
        prevLatestKey: "msg:m-25",
        isPrepending: false,
        shouldStickToBottom: false,
        isInputFocused: true,
      }),
    ).toBe("smooth");
  });

  it("does not scroll when appending while scrolled up and composer unfocused", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 26,
        prevCount: 25,
        latestKey: "msg:m-26",
        prevLatestKey: "msg:m-25",
        isPrepending: false,
        shouldStickToBottom: false,
        isInputFocused: false,
      }),
    ).toBe("none");
  });

  it("does not scroll on in-place edit or delete where latestKey is unchanged", () => {
    expect(
      resolveAutoScrollAction({
        chatId: "chat-1",
        prevChatId: "chat-1",
        count: 25,
        prevCount: 25,
        latestKey: "msg:m-25",
        prevLatestKey: "msg:m-25",
        isPrepending: false,
        shouldStickToBottom: true,
        isInputFocused: true,
      }),
    ).toBe("none");
  });
});
