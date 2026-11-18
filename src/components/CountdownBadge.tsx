import { useEffect, useState } from "react";

export function CountdownBadge({
  expiresAt,
  className = "",
}: {
  expiresAt: string | null;
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // Permanent contact chats have no expiry — nothing to count down.
  if (!expiresAt) return null;
  const end = new Date(expiresAt).getTime();

  const diff = Math.max(0, end - now);
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  const expired = diff <= 0;
  return (
    <div
      className={
        "inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium font-display tabular-nums " +
        (expired
          ? "bg-pulse/20 text-pulse ring-1 ring-pulse/30"
          : "bg-pulse/10 text-pulse ring-1 ring-pulse/20 ") +
        className
      }
    >
      <span className="size-1.5 rounded-full bg-pulse animate-pulse" />
      {expired
        ? "Expired"
        : `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`}
    </div>
  );
}
