import { onMounted } from "vue";
import { apiPost } from "~/utils/api";
import { ensureDeviceSession } from "~/utils/device-identity";

let bootPromise: Promise<string | null> | null = null;

export function useDeviceIdentity() {
  const deviceId = useState<string | null>("mb-device-id", () => null);
  const ready = useState<boolean>("mb-device-ready", () => false);

  onMounted(() => {
    if (ready.value) return;
    if (!bootPromise) {
      bootPromise = ensureDeviceSession({
        getDeviceIdentity: () =>
          apiPost<{ deviceId: string | null; hasSession: boolean }>("/api/device/identity"),
        registerDevice: ({ data }) =>
          apiPost<{ deviceId: string; nonce: string }>("/api/device/register", data as any),
        requestDeviceChallenge: ({ data }) =>
          apiPost<{ nonce: string | null; unknown: boolean }>("/api/device/challenge", data as any),
        verifyDeviceChallenge: ({ data }) =>
          apiPost<{ deviceId: string }>("/api/device/verify", data as any),
      });
    }
    void bootPromise.then((id) => {
      deviceId.value = id;
      ready.value = true;
    });
  });

  return { deviceId, ready };
}
