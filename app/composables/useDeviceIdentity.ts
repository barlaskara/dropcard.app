import { apiPost } from "~/utils/api";
import { ensureDeviceSession } from "~/utils/device-identity";

export function useDeviceIdentity() {
  const deviceId = useState<string | null>("mb-device-id", () => null);
  const ready = useState<boolean>("mb-device-ready", () => false);
  return { deviceId, ready };
}

/**
 * Called once from `app/plugins/bootstrap.client.ts` to verify or register the
 * on-device cryptographic session without duplicating work across components.
 */
export async function initDeviceIdentity() {
  const { deviceId, ready } = useDeviceIdentity();
  if (ready.value) return deviceId.value;

  const id = await ensureDeviceSession({
    getDeviceIdentity: () =>
      apiPost<{ deviceId: string | null; hasSession: boolean }>("/api/device/identity"),
    registerDevice: ({ data }) =>
      apiPost<{ deviceId: string; nonce: string }>("/api/device/register", data as any),
    requestDeviceChallenge: ({ data }) =>
      apiPost<{ nonce: string | null; unknown: boolean }>("/api/device/challenge", data as any),
    verifyDeviceChallenge: ({ data }) =>
      apiPost<{ deviceId: string }>("/api/device/verify", data as any),
  });

  deviceId.value = id;
  ready.value = true;
  return id;
}
