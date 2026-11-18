import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 shadow-lift md:bottom-20 print:hidden"
    >
      <WifiOff className="size-3.5" aria-hidden />
      <span>Offline — Cached slips &amp; chats active</span>
    </div>
  );
}
