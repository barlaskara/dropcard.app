export type AutoScrollAction = "none" | "auto" | "smooth";

export interface AutoScrollDecisionInput {
  chatId: string;
  prevChatId: string;
  count: number;
  prevCount: number;
  latestKey: string | null;
  prevLatestKey: string | null;
  isPrepending: boolean;
  shouldStickToBottom: boolean;
  isInputFocused: boolean;
}

/**
 * Determines whether the chat message viewport should auto-scroll when chat state updates.
 * Prepending older messages (pagination) or mutating existing messages never snaps to bottom.
 */
export function resolveAutoScrollAction(input: AutoScrollDecisionInput): AutoScrollAction {
  if (input.count <= 0) return "none";
  if (input.chatId !== input.prevChatId || input.prevCount <= 0) return "auto";
  if (input.isPrepending) return "none";
  if (input.latestKey === input.prevLatestKey) return "none";
  if (input.shouldStickToBottom || input.isInputFocused) return "smooth";
  return "none";
}
