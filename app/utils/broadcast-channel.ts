const NOTIFICATIONS_CHANNEL_NAME = "dropnote-notifications";

let sharedChannel: BroadcastChannel | null = null;

function getSharedNotificationsChannel(): BroadcastChannel | null {
  if (sharedChannel) return sharedChannel;
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    sharedChannel = new BroadcastChannel(NOTIFICATIONS_CHANNEL_NAME);
  } catch {
    sharedChannel = null;
  }
  return sharedChannel;
}

export function postNotificationsBroadcast(message: Record<string, unknown>): void {
  const bc = getSharedNotificationsChannel();
  if (!bc) return;
  try {
    bc.postMessage(message);
  } catch {
    // ignore BroadcastChannel errors
  }
}

export function subscribeNotificationsBroadcast(
  handler: (data: unknown) => void,
): () => void {
  const bc = getSharedNotificationsChannel();
  if (!bc) return () => {};
  const listener = (ev: MessageEvent) => {
    handler(ev.data);
  };
  bc.addEventListener("message", listener);
  return () => {
    bc.removeEventListener("message", listener);
  };
}
