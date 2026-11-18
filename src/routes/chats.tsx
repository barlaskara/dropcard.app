import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Cloud,
  Flame,
  Loader2,
  MapPin,
  MessagesSquare,
  PenTool,
  QrCode,
  ScanLine,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { listMyChats } from "@/lib/chats.functions";
import { removeCachedChat } from "@/lib/chat-cache";
import { removeConnection } from "@/lib/contacts.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useAuthed } from "@/hooks/useAuthed";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { AppShell } from "@/components/matchbox/AppShell";
import { ContactRequests } from "@/components/matchbox/ContactRequests";
import { ActiveMatchCard, PendingMatchCard } from "@/components/matchbox/MatchCelebration";
import { PushNotificationsCard } from "@/components/matchbox/PushNotificationsCard";
import { CountdownBadge } from "@/components/CountdownBadge";
import { BitmapCanvas } from "@/components/drawcode/BitmapCanvas";
import { SparkCodeModal } from "@/components/drawcode/SparkCodeModal";
import { hexToBytes, unpackBitmap } from "@/lib/drawcode/bitmap";
import { CartoonAvatar } from "@/lib/identity/avatar";
import { MAX_ACTIVE_MATCHES, useMatchbox } from "@/lib/matchbox/store";
import { countdown, timeAgo } from "@/lib/matchbox/time";

export const Route = createFileRoute("/chats")({
  head: () => ({
    meta: [
      { title: "Chats — Matchbox" },
      {
        name: "description",
        content:
          "Unified chats, contacts, and pending Sparks waiting for someone to scan and join. Held on this device — sync optionally anytime.",
      },
      { property: "og:title", content: "Chats — Matchbox" },
      {
        property: "og:description",
        content: "Contacts, active conversations, and pending Sparks in one place.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatsPage,
});

type ChatRow = {
  id: string;
  kind: "note" | "contact";
  waiting_for_join: boolean;
  my_keep: boolean;
  their_keep: boolean;
  last_activity_at: string;
  expires_at: string | null;
  bound: boolean;
  opener: string | null;
  label: string | null;
  doodle_hex: string | null;
  radius_m: number | null;
  location_label: string | null;
  claim_limit: number | null;
  claims_used: number | null;
  peer_name?: string | null;
  short_id: string | null;
  role: "a" | "b";
  message_count: number;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
};

/** Contacts drop off after a month of silence — warn in the final week. */
function idleWarning(lastActivityAt: string): string | null {
  const daysIdle = (Date.now() - new Date(lastActivityAt).getTime()) / 86_400_000;
  const left = Math.ceil(30 - daysIdle);
  if (left > 7) return null;
  return left <= 1 ? "Drops today" : `Drops in ${left}d`;
}

function DoodleThumb({ hex }: { hex: string }) {
  const bitmap = useMemo(() => {
    try {
      return unpackBitmap(hexToBytes(hex), 64);
    } catch {
      return null;
    }
  }, [hex]);

  if (!bitmap) return null;
  return (
    <div className="size-11 shrink-0 overflow-hidden rounded-xl border border-border bg-zinc-900 p-1">
      <BitmapCanvas
        bitmap={bitmap}
        gridSize={64}
        pixelColor="#e5e0d5"
        bgColor="#171615"
        showBorder={false}
        className="h-full w-full"
      />
    </div>
  );
}

function ChatsPage() {
  const fetchChats = useServerFn(listMyChats);
  const removeChat = useServerFn(removeConnection);
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();
  const { authed } = useAuthed();
  const { state, activeMatches, pendingMatches, peer } = useMatchbox();

  const [chats, setChats] = useState<ChatRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState<ChatRow | null>(null);
  const [viewingSlip, setViewingSlip] = useState<ChatRow | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    async function load() {
      try {
        const res = await fetchChats({ data: { anonToken: anonToken || undefined } });
        if (!alive) return;
        setChats(res.chats as ChatRow[]);
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    const id = setInterval(() => void load(), 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [fetchChats, anonToken, ready]);

  async function doRemove() {
    const target = confirmRemove;
    if (!target) return;
    setRemoving(true);
    try {
      await removeChat({ data: { chatId: target.id, anonToken: anonToken || undefined } });
      removeCachedChat(target.id);
      setChats((list) => list.filter((c) => c.id !== target.id));
      setConfirmRemove(null);
      toast.success(target.kind === "contact" ? "Contact removed" : "Chat deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove that chat.");
    } finally {
      setRemoving(false);
    }
  }

  const contacts = chats.filter((c) => c.kind === "contact");
  const activeSparks = chats.filter((c) => c.kind === "note" && !c.waiting_for_join);
  const pendingSparks = chats.filter((c) => c.kind === "note" && c.waiting_for_join);

  const requests = state.his.filter((h) => h.kind === "request" && h.status === "sent");
  const waitingHis = state.his.filter((h) => h.kind === "hi" && h.status === "sent");

  const hasAnyContent =
    chats.length > 0 ||
    activeMatches.length > 0 ||
    pendingMatches.length > 0 ||
    requests.length > 0 ||
    waitingHis.length > 0;

  const renderChatCard = (c: ChatRow) => {
    const warn = c.kind === "contact" ? idleWarning(c.last_activity_at) : null;
    const showQr = c.kind === "note" && c.role === "a" && !!c.short_id;
    const title = c.peer_name
      ? c.peer_name
      : c.kind === "contact"
        ? `Contact · ${c.id.slice(0, 4)}`
        : c.waiting_for_join
          ? c.label || (c.short_id ? `Spark · ${c.short_id.toUpperCase()}` : "Pending Spark")
          : c.bound
            ? c.label || "Matched Spark"
            : `Stranger #${c.id.slice(0, 4)}`;

    return (
      <li key={c.id} className="surface-card overflow-hidden">
        <Link
          to="/chat/$chatId"
          params={{ chatId: c.id }}
          className="theme-motion flex items-start gap-3 p-4 hover:bg-secondary/40"
        >
          {c.doodle_hex ? (
            <DoodleThumb hex={c.doodle_hex} />
          ) : (
            <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-secondary text-primary">
              {c.waiting_for_join ? (
                <Sparkles className="size-5" aria-hidden />
              ) : (
                <MessagesSquare className="size-5" aria-hidden />
              )}
            </span>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-display text-sm font-bold text-foreground">
                {title}
              </span>
              {c.kind === "contact" ? (
                warn ? (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-destructive">
                    {warn}
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Kept
                  </span>
                )
              ) : (
                c.expires_at && <CountdownBadge expiresAt={c.expires_at} />
              )}
            </div>

            {c.last_body ? (
              <p className="line-clamp-1 text-sm text-muted-foreground">
                {c.last_from_me && <span className="font-medium text-foreground/75">You: </span>}
                {c.last_body}
              </p>
            ) : (
              <p className="line-clamp-1 text-sm italic text-muted-foreground">
                {c.opener ? `“${c.opener}”` : "No messages yet."}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px]">
              {c.kind === "note" && (
                <span
                  className={
                    c.waiting_for_join
                      ? "font-semibold text-amber-500 dark:text-amber-400"
                      : "font-semibold text-primary"
                  }
                >
                  {c.waiting_for_join
                    ? "Pending · waiting for someone to scan & join"
                    : "Connected"}
                </span>
              )}
              {c.radius_m && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <MapPin className="size-3 text-primary" aria-hidden />
                  <span>
                    {c.location_label ? `${c.location_label} · ` : ""}
                    {c.radius_m >= 1000 ? `${c.radius_m / 1000} km` : `${c.radius_m} m`} lock
                  </span>
                </span>
              )}
            </div>
          </div>
        </Link>

        <div className="flex items-center border-t border-border/80 bg-secondary/20">
          {showQr && (
            <button
              type="button"
              onClick={() => setViewingSlip(c)}
              className="flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              {c.doodle_hex ? (
                <>
                  <PenTool className="size-3.5 text-primary" aria-hidden />
                  <span>Show Paper DrawCode</span>
                </>
              ) : (
                <>
                  <QrCode className="size-3.5 text-primary" aria-hidden />
                  <span>Show QR</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmRemove(c)}
            className="ml-auto flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden />
            <span>{c.kind === "contact" ? "Remove" : c.waiting_for_join ? "Cancel spark" : "Delete"}</span>
          </button>
        </div>
      </li>
    );
  };

  return (
    <AppShell
      title="Chats"
      subtitle="Sparks, matches & kept conversations on this device"
    >
      <div className="space-y-6">
        <PushNotificationsCard variant="banner" />
        <ContactRequests />

        {loading && !hasAnyContent ? (
          <div className="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
            <span>Loading chats…</span>
          </div>
        ) : !hasAnyContent ? (
          <div className="surface-card space-y-4 p-8 text-center">
            <MessagesSquare className="mx-auto size-7 text-muted-foreground" aria-hidden />
            <div className="space-y-1">
              <p className="font-display text-lg font-bold text-foreground">No chats yet</p>
              <p className="mx-auto max-w-xs text-sm text-muted-foreground">
                Every Spark you drop opens a pending chat right here until someone scans it and
                joins.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Link
                to="/"
                className="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
              >
                <Flame className="size-3.5" aria-hidden />
                <span>Drop a Spark</span>
              </Link>
              <Link
                to="/scan"
                className="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
              >
                <ScanLine className="size-3.5" aria-hidden />
                <span>Scan Slip</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {contacts.length > 0 && (
              <section className="space-y-2.5">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Contacts ({contacts.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    No countdown — kept while you both keep talking.
                  </p>
                </div>
                <ul className="space-y-3">{contacts.map(renderChatCard)}</ul>
              </section>
            )}

            {activeSparks.length > 0 && (
              <section className="space-y-2.5">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Active Chats ({activeSparks.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Live conversations — 48h sparks can be marked Keep if you both agree.
                  </p>
                </div>
                <ul className="space-y-3">{activeSparks.map(renderChatCard)}</ul>
              </section>
            )}

            {pendingSparks.length > 0 && (
              <section className="space-y-2.5">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Pending Sparks ({pendingSparks.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Created and waiting for the other person to scan your slip or QR to join.
                  </p>
                </div>
                <ul className="space-y-3">{pendingSparks.map(renderChatCard)}</ul>
              </section>
            )}

            {(activeMatches.length > 0 || pendingMatches.length > 0) && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Radar Matches · {activeMatches.length} of {MAX_ACTIVE_MATCHES}
                </h2>
                {activeMatches.map((m) => (
                  <ActiveMatchCard key={m.id} match={m} />
                ))}
                {pendingMatches.map((m) => (
                  <PendingMatchCard key={m.id} match={m} />
                ))}
              </section>
            )}

            {requests.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Message requests sent
                </h2>
                {requests.map((r) => {
                  const p = peer(r.peerId);
                  return (
                    <div key={r.id} className="surface-card p-4">
                      <p className="text-sm font-medium">{p?.displayHint ?? r.peerId}</p>
                      <p className="mt-1 text-xs text-muted-foreground">“{r.note}”</p>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Sent {timeAgo(r.sentAt)} · refunds in{" "}
                        {countdown(r.sentAt + 24 * 3600 * 1000)}
                      </p>
                    </div>
                  );
                })}
              </section>
            )}

            {waitingHis.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Hi&apos;s waiting
                </h2>
                {waitingHis.map((h) => {
                  const p = peer(h.peerId);
                  return (
                    <div key={h.id} className="surface-card flex items-center gap-3 p-4">
                      <CartoonAvatar
                        seed={p?.avatarSeed ?? h.peerId}
                        size={40}
                        fuzz={p?.anonymity ?? 0}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {p?.displayHint ?? h.peerId}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Hi sent {timeAgo(h.sentAt)} · refunds in{" "}
                          {countdown(h.sentAt + 24 * 3600 * 1000)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-2">
          <Link
            to="/pair"
            className="surface-card theme-motion flex min-h-11 items-center justify-center gap-2 px-4 py-3 text-xs font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          >
            <Smartphone className="size-4 text-primary" aria-hidden />
            <span>Link another device to these chats</span>
          </Link>
          {!authed && (
            <Link
              to="/auth"
              search={{ next: "/chats" }}
              className="surface-card theme-motion flex min-h-11 items-center justify-center gap-2 px-4 py-3 text-xs font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            >
              <Cloud className="size-4 text-primary" aria-hidden />
              <span>Create an account to sync across devices</span>
            </Link>
          )}
        </div>
      </div>

      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => !removing && setConfirmRemove(null)}
        >
          <div
            className="surface-card w-full max-w-md space-y-4 p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-foreground">
                {confirmRemove.kind === "contact"
                  ? "Remove this contact?"
                  : confirmRemove.waiting_for_join
                    ? "Cancel this pending Spark?"
                    : "Delete this chat?"}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {confirmRemove.waiting_for_join
                  ? "This removes the pending chat and its Spark from your list."
                  : "The conversation and its messages are deleted for both of you. This can't be undone."}
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={removing}
                onClick={doRemove}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/15 px-4 text-sm font-semibold text-destructive disabled:opacity-50"
              >
                {removing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="size-4" aria-hidden />
                )}
                <span>Yes, remove</span>
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => setConfirmRemove(null)}
                className="min-h-10 w-full rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {viewingSlip && viewingSlip.short_id && (
        <SparkCodeModal
          open
          onClose={() => setViewingSlip(null)}
          shortId={viewingSlip.short_id}
          doodleHex={viewingSlip.doodle_hex}
          title={viewingSlip.label}
          message={viewingSlip.opener}
        />
      )}
    </AppShell>
  );
}
