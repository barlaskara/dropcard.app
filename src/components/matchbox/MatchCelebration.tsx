import { Link, useNavigate } from "@tanstack/react-router";
import { TicketPercent } from "lucide-react";
import { MatchOfferBanner } from "./MatchOfferBanner";
import { CartoonAvatar } from "@/lib/identity/avatar";
import type { MatchRecord, Peer } from "@/lib/matchbox/types";
import { MAX_ACTIVE_MATCHES, useMatchbox } from "@/lib/matchbox/store";
import { countdown } from "@/lib/matchbox/time";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MATCH_EXPIRY_MS } from "@/lib/matchbox/types";

export function MatchCelebration({
  peer,
  variant,
  onClose,
}: {
  peer: Peer;
  variant: "mutual" | "pending";
  onClose: () => void;
}) {
  const { state } = useMatchbox();
  const me = state.identity;
  const peerPool = state.pools.find((p) => p.id === peer.pool);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm text-center">
        <DialogTitle className="sr-only">
          {variant === "mutual" ? "It's mutual" : "Pending match"}
        </DialogTitle>
        <div className="animate-pop space-y-4 py-2">
          <div className="flex items-center justify-center gap-2">
            <CartoonAvatar
              seed={me?.avatarSeed || me?.publicKeyHex || "me-local"}
              size={72}
              config={me?.avatarConfig}
              imageUrl={me?.avatarDataUrl}
            />
            <span className="text-2xl" aria-hidden>
              ·
            </span>
            <CartoonAvatar seed={peer.avatarSeed} size={72} fuzz={peer.anonymity * 0.4} />
          </div>
          {variant === "mutual" ? (
            <>
              <h2 className="font-display text-2xl font-bold">You both said Hi</h2>
              <p className="text-sm text-muted-foreground">
                Mutual, so the thread is open. If neither of you writes within 48 hours it quietly
                expires — no scores, no notifications to anyone else.
              </p>
              {peerPool?.offer?.active && (
                <MatchOfferBanner pool={peerPool} contextId={peer.id} compact />
              )}
              <Link
                to="/chats"
                onClick={onClose}
                className="theme-motion inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground shadow-soft"
              >
                Open chats
              </Link>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold">Pending match</h2>
              <p className="text-sm text-muted-foreground">
                You're both in — but you're at {MAX_ACTIVE_MATCHES}/{MAX_ACTIVE_MATCHES} active
                matches. Nothing was dropped. This one waits until you free a slot yourself.
              </p>
              <Link
                to="/chats"
                onClick={onClose}
                className="theme-motion inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground shadow-soft"
              >
                Manage matches
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="theme-motion min-h-11 w-full rounded-xl border border-border text-sm hover:bg-surface-2"
          >
            Stay on Radar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PendingMatchCard({ match }: { match: MatchRecord }) {
  const { peer } = useMatchbox();
  const p = peer(match.peerId);
  if (!p) return null;
  return (
    <div className="surface-card flex items-center gap-3 border-amber-500/40 p-4">
      <CartoonAvatar seed={p.avatarSeed} size={48} fuzz={p.anonymity} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Pending match · {p.displayHint}</p>
        <p className="text-xs text-muted-foreground">
          Waiting for a free slot. Nothing expires on its own to make room.
        </p>
      </div>
    </div>
  );
}

export function ActiveMatchCard({ match }: { match: MatchRecord }) {
  const navigate = useNavigate();
  const { peer, closeMatch, state } = useMatchbox();

  const p = peer(match.peerId);
  if (!p) return null;
  const silent = !match.lastMessageAt;
  const peerPool = state.pools.find((pool) => pool.id === p.pool);
  const activeOffer = peerPool?.offer?.active ? peerPool.offer : undefined;
  return (
    <div className="surface-card flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <CartoonAvatar seed={p.avatarSeed} size={48} fuzz={p.anonymity * 0.5} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{p.displayHint}</p>
          <p className="truncate text-xs text-muted-foreground">
            {silent
              ? `No messages yet · expires in ${countdown(match.createdAt + MATCH_EXPIRY_MS)}`
              : "Chat open"}
          </p>
          {activeOffer && (
            <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-semibold text-primary">
              <TicketPercent className="size-3.5 shrink-0" aria-hidden />
              <span>
                {activeOffer.discountLabel} at {peerPool?.name} · Code {activeOffer.code}
              </span>
            </p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (match.threadId) {
              void navigate({ to: "/chat/$chatId", params: { chatId: match.threadId } });
            } else {
              void navigate({ to: "/chats" });
            }
          }}
          className="theme-motion min-h-11 flex-1 rounded-xl bg-primary px-4 text-center text-sm font-semibold text-primary-foreground shadow-soft"
        >
          Open chat
        </button>

        <button
          type="button"
          onClick={() => closeMatch(match.id)}
          className="theme-motion min-h-11 rounded-xl border border-border px-4 text-sm text-muted-foreground hover:bg-surface-2 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}
