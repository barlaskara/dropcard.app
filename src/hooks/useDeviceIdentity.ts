import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getDeviceIdentity,
  registerDevice,
  requestDeviceChallenge,
  verifyDeviceChallenge,
} from "@/lib/device.functions";
import { ensureDeviceSession } from "@/lib/device-identity";

/**
 * Boots the device identity: generates a keypair on first launch and makes
 * sure a verified httpOnly device session cookie exists. Returns the device
 * id once ready.
 */
export function useDeviceIdentity() {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const getIdentity = useServerFn(getDeviceIdentity);
  const register = useServerFn(registerDevice);
  const challenge = useServerFn(requestDeviceChallenge);
  const verify = useServerFn(verifyDeviceChallenge);

  useEffect(() => {
    let alive = true;
    ensureDeviceSession({
      getDeviceIdentity: () => getIdentity({}) as never,
      registerDevice: register as never,
      requestDeviceChallenge: challenge as never,
      verifyDeviceChallenge: verify as never,
    }).then((id) => {
      if (!alive) return;
      setDeviceId(id);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [getIdentity, register, challenge, verify]);

  return { deviceId, ready };
}
