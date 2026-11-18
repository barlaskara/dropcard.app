import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { UserPlus } from "lucide-react";
import { listContactRequests, respondToContactRequest } from "@/lib/contacts.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";

type RequestRow = { id: string; created_at: string; display_name: string | null };

/** Pending "someone scanned your code" requests, with accept / ignore. */
export function ContactRequests({ onChange }: { onChange?: () => void }) {
  const fetchRequests = useServerFn(listContactRequests);
  const respond = useServerFn(respondToContactRequest);
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();

  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchRequests({ data: { anonToken: anonToken || undefined } });
    setRequests(res.requests as RequestRow[]);
  }, [fetchRequests, anonToken]);

  useEffect(() => {
    if (!ready) return;
    load().catch(() => {});
    const id = setInterval(() => load().catch(() => {}), 10000);
    return () => clearInterval(id);
  }, [ready, load]);

  if (!requests.length) return null;

  async function answer(id: string, accept: boolean) {
    setBusy(id);
    try {
      await respond({ data: { requestId: id, accept, anonToken: anonToken || undefined } });
      await load();
      onChange?.();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
        <UserPlus className="size-3.5" aria-hidden />
        <span>Connect requests</span>
      </p>
      <ul className="space-y-2">
        {requests.map((r) => (
          <li
            key={r.id}
            className="surface-card flex items-center gap-3 border-primary/30 p-4"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-sm font-semibold text-foreground">
                {r.display_name ?? `Someone · ${r.id.slice(0, 4)}`}
              </p>
              <p className="text-xs text-muted-foreground">wants to stay connected</p>
            </div>
            <button
              type="button"
              disabled={busy === r.id}
              onClick={() => answer(r.id, true)}
              className="theme-motion min-h-9 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy === r.id}
              onClick={() => answer(r.id, false)}
              className="theme-motion min-h-9 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
            >
              Ignore
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
