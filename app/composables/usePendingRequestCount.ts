/**
 * Shared pending incoming connect request count (updated by `bootstrap.client.ts`)
 * so multiple nav/badge consumers never spawn duplicate polling intervals.
 */
export function usePendingRequestCount() {
  return useState<number>("mb-pending-requests", () => 0);
}
