import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { CartoonAvatar } from "@/lib/identity/avatar";
import type { Peer } from "@/lib/matchbox/types";
import { timeAgo } from "@/lib/matchbox/time";
import { cn } from "@/lib/utils";
import { HiButton } from "./HiActions";

export interface RadarPeerView extends Peer {
  alreadySentByMe?: boolean;
  mutualChatId?: string | null;
}

export function PresenceDot({ presence }: { presence: Peer["presence"] }) {
  const map = {
    active: { cls: "bg-emerald-500", label: "Present now" },
    idle: { cls: "bg-amber-500", label: "Idle" },
    left: { cls: "bg-muted-foreground", label: "Left the space" },
  } as const;
  const p = map[presence];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={cn("size-2 rounded-full", p.cls)} aria-hidden />
      <span>{p.label}</span>
    </span>
  );
}

export function PresenceCard({ peer, compact }: { peer: Peer; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <CartoonAvatar seed={peer.avatarSeed} size={compact ? 44 : 56} fuzz={peer.anonymity} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{peer.displayHint}</p>
        <p className="truncate text-xs text-muted-foreground">{peer.caption}</p>
      </div>
    </div>
  );
}

/** Large swipe card — best for focused one-by-one discovery. */
export function RadarCard({
  peer,
  onPass,
  hiSent,
  hiBusy,
  onSayHi,
}: {
  peer: RadarPeerView;
  onPass: () => void;
  hiSent: boolean;
  hiBusy?: boolean;
  onSayHi?: (peerId: string) => void | Promise<void>;
}) {
  return (
    <article className="surface-card overflow-hidden">
      <div className="relative grid place-items-center border-b border-border bg-secondary/40 px-6 py-10">
        <CartoonAvatar seed={peer.avatarSeed} size={160} fuzz={peer.anonymity} />
        {peer.anonymity > 0.4 && (
          <span className="absolute top-3 right-3 rounded-lg border border-border bg-background/85 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur-sm">
            Fuzzed presentation
          </span>
        )}
      </div>
      <div className="space-y-4 p-5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate font-display text-xl font-bold text-foreground">
              {peer.displayHint}
            </h2>
            <PresenceDot presence={peer.presence} />
          </div>
          <p className="text-sm italic text-muted-foreground">“{peer.caption}”</p>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
          <span className="font-mono">Visitor {peer.id.slice(0, 6)}</span>
          <span>Seen {timeAgo(peer.lastSeenAt)}</span>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onPass}
            className="theme-motion min-h-12 flex-1 rounded-xl border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
          >
            Not now
          </button>
          {peer.mutualChatId ? (
            <Link
              to="/chat/$chatId"
              params={{ chatId: peer.mutualChatId }}
              className="theme-motion inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-soft hover:brightness-105"
            >
              <MessageCircle className="size-4" aria-hidden />
              <span>Open Mutual Chat</span>
            </Link>
          ) : (
            <HiButton
              peerId={peer.id}
              sent={hiSent}
              busy={hiBusy}
              onSayHi={onSayHi}
              className="flex-[2]"
            />
          )}
        </div>
      </div>
    </article>
  );
}

/** Compact card — best for scanning the entire room or space at once. */
export function RadarGridCard({
  peer,
  hiSent,
  hiBusy,
  onSayHi,
}: {
  peer: RadarPeerView;
  hiSent: boolean;
  hiBusy?: boolean;
  onSayHi?: (peerId: string) => void | Promise<void>;
}) {
  return (
    <article className="surface-card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-primary/40">
      <div className="flex items-start gap-3">
        <CartoonAvatar seed={peer.avatarSeed} size={52} fuzz={peer.anonymity} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">{peer.displayHint}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">“{peer.caption}”</p>
          <div className="mt-1.5">
            <PresenceDot presence={peer.presence} />
          </div>
        </div>
      </div>
      {peer.mutualChatId ? (
        <Link
          to="/chat/$chatId"
          params={{ chatId: peer.mutualChatId }}
          className="theme-motion inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white shadow-soft"
        >
          <MessageCircle className="size-3.5" aria-hidden />
          <span>Open Chat</span>
        </Link>
      ) : (
        <HiButton peerId={peer.id} sent={hiSent} busy={hiBusy} onSayHi={onSayHi} size="sm" />
      )}
    </article>
  );
}
