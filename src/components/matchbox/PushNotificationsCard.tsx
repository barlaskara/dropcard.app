import { Bell, BellOff, Check, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { usePushNotifications } from "@/hooks/usePushNotifications";

interface PushNotificationsCardProps {
  variant?: "banner" | "card";
}

export function PushNotificationsCard({ variant = "card" }: PushNotificationsCardProps) {
  const {
    supported,
    permission,
    subscribed,
    busy,
    enablePush,
    disablePush,
    sendTestNotification,
  } = usePushNotifications();

  if (!supported) {
    if (variant === "banner") return null;
    return (
      <section className="surface-card p-4 text-xs text-muted-foreground">
        Push notifications aren&apos;t supported by this browser.
      </section>
    );
  }

  const isEnabled = permission === "granted" && subscribed;
  const isGrantedOnly = permission === "granted" && !subscribed;

  // Banner inside Chats only prompts when notifications haven't been configured yet
  if (variant === "banner") {
    if (permission !== "default") return null;
    return (
      <div className="surface-card mb-4 flex items-center justify-between gap-3 border-primary/25 p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
            <Bell className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">Get chat alerts</p>
            <p className="truncate text-[11px] text-muted-foreground">
              Know immediately when someone joins your Spark or replies.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const res = await enablePush();
            if (res.ok) {
              toast.success("Chat notifications enabled");
            } else {
              toast.error(res.reason);
            }
          }}
          className="theme-motion shrink-0 min-h-9 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Enabling…" : "Enable"}
        </button>
      </div>
    );
  }

  return (
    <section className="surface-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${
              permission === "denied"
                ? "bg-destructive/12 text-destructive"
                : isEnabled || isGrantedOnly
                  ? "bg-emerald-500/12 text-emerald-500"
                  : "bg-primary/12 text-primary"
            }`}
          >
            {permission === "denied" ? (
              <BellOff className="size-4" aria-hidden />
            ) : (
              <Bell className="size-4" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-foreground">Chat Push Notifications</p>
              {(isEnabled || isGrantedOnly) && (
                <Check className="size-3.5 text-emerald-500 shrink-0" aria-hidden />
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {permission === "denied"
                ? "Blocked in browser settings — allow notifications to get alerts."
                : isEnabled
                  ? "Active for new messages, Spark joins & mutual matches."
                  : isGrantedOnly
                    ? "Browser alerts allowed · tap Enable Push to register background alerts."
                    : "Receive background alerts when someone messages you."}
            </p>
          </div>
        </div>

        {permission !== "denied" && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (isEnabled) {
                await disablePush();
                toast("Push notifications paused");
              } else {
                const res = await enablePush();
                if (res.ok) {
                  toast.success("Push notifications enabled");
                } else {
                  toast.error(res.reason);
                }
              }
            }}
            className={`theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50 ${
              isEnabled
                ? "border border-border bg-surface-2 text-foreground hover:bg-surface-2/80"
                : "bg-primary text-primary-foreground shadow-soft"
            }`}
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            <span>{isEnabled ? "Pause" : isGrantedOnly ? "Sync Push" : "Enable"}</span>
          </button>
        )}
      </div>

      {(isEnabled || isGrantedOnly) && (
        <div className="border-t border-border pt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">
            Works even when the app is closed or on your Home Screen.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const res = await sendTestNotification();
              if (res.ok) {
                toast.success("Test notification dispatched");
              } else {
                toast.error(res.reason);
              }
            }}
            className="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-medium text-foreground hover:bg-surface-2/80 disabled:opacity-50"
          >
            <Send className="size-3" aria-hidden />
            <span>Test</span>
          </button>
        </div>
      )}
    </section>
  );
}
