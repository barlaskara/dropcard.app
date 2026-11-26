import type { PushChannelProvider, PushNotificationPayload } from "@dropnote/contracts";

export interface PushChannelPort {
  readonly provider: PushChannelProvider;
  send(input: {
    deviceIds?: (string | null | undefined)[];
    userIds?: (string | null | undefined)[];
    payload: PushNotificationPayload;
  }): Promise<{ sent: number }>;
}
