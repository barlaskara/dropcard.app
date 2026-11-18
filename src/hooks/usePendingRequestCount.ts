import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listContactRequests } from "@/lib/contacts.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";

/** Number of pending incoming connect requests, polled slowly for the nav dot. */
export function usePendingRequestCount() {
  const fetchRequests = useServerFn(listContactRequests);
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const load = () =>
      fetchRequests({ data: { anonToken: anonToken || undefined } })
        .then((r) => alive && setCount(r.requests.length))
        .catch(() => {});
    load();
    const id = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [fetchRequests, anonToken, ready]);

  return count;
}
