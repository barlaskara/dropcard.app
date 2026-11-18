import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { useAuthed } from "@/hooks/useAuthed";
import { adoptCurrentDevice } from "@/lib/device.functions";

/**
 * Boots on-device identity for every visitor (no account required) and,
 * once a session exists, lets the signed-in account adopt this device so
 * history syncs across devices.
 */
export function DeviceIdentityBoot() {
  const { deviceId, ready } = useDeviceIdentity();
  const { authed, ready: authReady } = useAuthed();
  const adopt = useServerFn(adoptCurrentDevice);
  const adopted = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !authReady || !authed || !deviceId) return;
    if (adopted.current === deviceId) return;
    adopted.current = deviceId;
    adopt({ data: {} }).catch(() => {
      adopted.current = null;
    });
  }, [ready, authReady, authed, deviceId, adopt]);

  return null;
}
