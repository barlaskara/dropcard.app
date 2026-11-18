import { Link } from "@tanstack/react-router";
import { MapPin, MessagesSquare, X } from "lucide-react";

export function DropGuideBanner({
  pendingChatsCount,
  onHide,
}: {
  pendingChatsCount?: number;
  onHide: () => void;
}) {
  return (
    <div className="surface-card space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-foreground">How Paper Sparks work</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Draw a quick paper slip, capture it here, and hand it over — no printer needed. Every
            Spark immediately creates a <strong className="text-foreground">Pending Chat</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={onHide}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Hide guideline"
        >
          <X className="size-3.5" aria-hidden />
          <span>Hide</span>
        </button>
      </div>

      <ol className="list-inside list-decimal space-y-1 text-xs text-muted-foreground">
        <li>
          Draw <strong className="text-foreground">4 corner markers</strong> — a hollow{" "}
          <strong className="text-foreground">Donut (○)</strong> or{" "}
          <strong className="text-foreground">Square (■)</strong> in the top-left corner and{" "}
          <strong className="text-foreground">3 solid dots (●)</strong> in the other corners — then
          doodle inside.
        </li>
        <li>
          Tap <strong className="text-foreground">Open Camera</strong> to capture{" "}
          <strong className="text-foreground">3–5 scans</strong> for consensus.
        </li>
        <li>Attach a short note and hand the slip to someone nearby to scan.</li>
      </ol>

      <div className="flex flex-wrap gap-3 border-t border-border pt-2.5 text-xs font-semibold">
        <Link to="/chats" className="inline-flex items-center gap-1 text-primary hover:underline">
          <MessagesSquare className="size-3.5" aria-hidden />
          <span>
            Pending Chats{pendingChatsCount ? ` (${pendingChatsCount})` : ""}
          </span>
        </Link>
        <Link
          to="/spaces"
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <MapPin className="size-3.5" aria-hidden />
          <span>Join or Host a Café / Uni Pool</span>
        </Link>
      </div>
    </div>
  );
}
