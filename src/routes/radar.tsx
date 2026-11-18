import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Layers,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  TicketPercent,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/matchbox/AppShell";
import { RadarCard, RadarGridCard, type RadarPeerView } from "@/components/matchbox/RadarCards";
import { PendingMatchCard } from "@/components/matchbox/MatchCelebration";
import { Slider } from "@/components/ui/slider";
import { CartoonAvatar } from "@/lib/identity/avatar";
import { getAnonToken } from "@/lib/anon";
import { playMatchSound } from "@/lib/drawcode";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { checkInHostedPool, listSpacePeers, sendSpaceHi } from "@/lib/spaces.functions";
import { useMatchbox } from "@/lib/matchbox/store";
import type { RadarView } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/radar")({
  head: () => ({
    meta: [
      { title: "Radar — Matchbox" },
      {
        name: "description",
        content:
          "See who is checked into this space or nearby pool, set your blur & caption inline, and send a blind mutual Hi.",
      },
      { property: "og:title", content: "Radar — Matchbox" },
      { property: "og:description", content: "Presence-based, private, and never public." },
    ],
  }),
  component: RadarPage,
});

const CAPTION_IDEAS = ["Waiting for a friend.", "Reading / coffee break.", "Down to chat."];

function RadarPage() {
  const navigate = useNavigate();
  const { ready: deviceReady } = useDeviceIdentity();
  const { state, setPresence, pendingMatches } = useMatchbox();

  const checkInFn = useServerFn(checkInHostedPool);
  const fetchPeersFn = useServerFn(listSpacePeers);
  const sendHiFn = useServerFn(sendSpaceHi);

  const [manualView, setManualView] = useState<RadarView | null>(null);
  const [index, setIndex] = useState(0);
  const [livePeers, setLivePeers] = useState<RadarPeerView[]>([]);
  const [loadingPeers, setLoadingPeers] = useState(true);
  const [passedIds, setPassedIds] = useState<Set<string>>(() => new Set());
  const [sendingHiId, setSendingHiId] = useState<string | null>(null);

  // Inline Presence editor state (replaces extra hop to /presence)
  const [editingPresence, setEditingPresence] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(state.presence.caption);
  const [anonymityDraft, setAnonymityDraft] = useState(state.presence.anonymity);

  useEffect(() => {
    setCaptionDraft(state.presence.caption);
    setAnonymityDraft(state.presence.anonymity);
  }, [state.presence.caption, state.presence.anonymity]);

  const pool = state.presence.pool;

  const refreshRadar = useCallback(async () => {
    const anonToken = getAnonToken() || undefined;
    try {
      await checkInFn({
        data: {
          shortId: pool,
          anonToken,
          caption: state.presence.caption,
          anonymity: state.presence.anonymity,
          avatarSeed: state.identity?.avatarSeed || state.identity?.publicKeyHex,
          displayHint: state.identity?.id,
        },
      });
    } catch {
      // keep reading peers even if heartbeat skipped
    }

    try {
      const res = await fetchPeersFn({ data: { shortId: pool, anonToken } });
      if (res?.peers) {
        setLivePeers(res.peers as RadarPeerView[]);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingPeers(false);
    }
  }, [
    checkInFn,
    fetchPeersFn,
    pool,
    state.identity?.avatarSeed,
    state.identity?.id,
    state.identity?.publicKeyHex,
    state.presence.anonymity,
    state.presence.caption,
  ]);

  useEffect(() => {
    if (!deviceReady) return;
    setLoadingPeers(true);
    void refreshRadar();
    const timer = setInterval(() => void refreshRadar(), 12_000);
    return () => clearInterval(timer);
  }, [deviceReady, refreshRadar]);

  const peers = useMemo(() => {
    const blocked = new Set(state.blocked);
    return livePeers.filter((p) => !passedIds.has(p.id) && !blocked.has(p.id));
  }, [livePeers, passedIds, state.blocked]);

  const recommended: RadarView = peers.length >= 13 ? "swipe" : "grid";
  const view = manualView ?? recommended;

  const current = peers[Math.min(index, Math.max(0, peers.length - 1))];
  const poolMeta = state.pools.find((p) => p.id === pool) ??
    state.pools[0] ?? { id: "open", name: "Open · nearby", kind: "gps" as const };

  const handleSavePresence = () => {
    setPresence({
      caption: captionDraft.trim(),
      anonymity: anonymityDraft,
      checkedInAt: Date.now(),
    });
    setEditingPresence(false);
    toast.success("Presence updated for this space");
    setTimeout(() => void refreshRadar(), 250);
  };

  const handleSayHi = async (targetDeviceId: string) => {
    if (sendingHiId) return;
    setSendingHiId(targetDeviceId);
    try {
      const res = await sendHiFn({
        data: { toDeviceId: targetDeviceId, anonToken: getAnonToken() || undefined },
      });
      if (res.status === "mutual" && res.chatId) {
        try {
          playMatchSound();
        } catch {
          // ignore
        }
        setLivePeers((list) =>
          list.map((p) =>
            p.id === targetDeviceId
              ? { ...p, alreadySentByMe: true, mutualChatId: res.chatId }
              : p,
          ),
        );
        toast.success("It's mutual!", {
          description: "You both said Hi — opening your private chat.",
          action: {
            label: "Open Chat",
            onClick: () => void navigate({ to: "/chat/$chatId", params: { chatId: res.chatId! } }),
          },
        });
      } else {
        setLivePeers((list) =>
          list.map((p) => (p.id === targetDeviceId ? { ...p, alreadySentByMe: true } : p)),
        );
        toast.success("Hi sent silently", {
          description: "They'll only know if they say Hi back to you.",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send Hi right now.");
    } finally {
      setSendingHiId(null);
    }
  };

  return (
    <AppShell
      title="Radar"
      subtitle={`${peers.length} ${peers.length === 1 ? "person" : "people"} live · ${poolMeta.name}`}
      right={
        <button
          type="button"
          onClick={() => void refreshRadar()}
          aria-label="Refresh Radar"
          className="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        >
          <RefreshCw className={cn("size-3.5", loadingPeers && "animate-spin")} aria-hidden />
          <span>Sync</span>
        </button>
      }
    >
      <div className="space-y-4">
        {/* Pool Switcher + View Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/spaces"
            className="theme-motion inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-secondary"
          >
            {poolMeta.kind === "gps" ? (
              <MapPin className="size-3.5 text-primary" aria-hidden />
            ) : (
              <QrCode className="size-3.5 text-primary" aria-hidden />
            )}
            <span>{poolMeta.name}</span>
          </Link>

          <Link
            to="/spaces"
            search={{ mode: "host" }}
            className="theme-motion inline-flex min-h-10 items-center rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
          >
            Host a Space
          </Link>

          <div
            role="group"
            aria-label="Radar view"
            className="ml-auto inline-flex rounded-xl border border-border bg-secondary p-0.5"
          >
            {(["swipe", "grid"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setManualView(v)}
                className={cn(
                  "theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium",
                  view === v
                    ? "bg-primary font-bold text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v === "swipe" ? <Layers className="size-3.5" /> : <LayoutGrid className="size-3.5" />}
                <span>{v === "swipe" ? "Swipe" : "Grid"}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Inline My Presence Card (replaces extra jump to /presence) */}
        <section className="surface-card overflow-hidden">
          <button
            type="button"
            onClick={() => setEditingPresence((v) => !v)}
            className="theme-motion flex w-full items-center gap-3 p-3.5 text-left hover:bg-secondary/40"
          >
            <CartoonAvatar
              seed={state.identity?.avatarSeed || state.identity?.publicKeyHex || "me-local"}
              size={44}
              fuzz={state.presence.anonymity}
              config={state.identity?.avatarConfig}
              imageUrl={state.identity?.avatarDataUrl}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-foreground">Your presence in {poolMeta.name}</span>
                <span className="font-mono text-[11px] text-primary tabular-nums">
                  {Math.round(state.presence.anonymity * 100)}% blur
                </span>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                “{state.presence.caption || "Tap to add a short status note"}”
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
              <SlidersHorizontal className="size-3.5" aria-hidden />
              <span>{editingPresence ? "Hide" : "Edit"}</span>
              {editingPresence ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </span>
          </button>

          {editingPresence && (
            <div className="space-y-4 border-t border-border p-4">
              <div className="flex items-center gap-4">
                <CartoonAvatar
                  seed={state.identity?.avatarSeed || state.identity?.publicKeyHex || "me-local"}
                  size={64}
                  fuzz={anonymityDraft}
                  config={state.identity?.avatarConfig}
                  imageUrl={state.identity?.avatarDataUrl}
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">Avatar Fuzziness</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {Math.round(anonymityDraft * 100)}%
                    </span>
                  </div>
                  <Slider
                    value={[anonymityDraft * 100]}
                    onValueChange={([v]) => setAnonymityDraft((v ?? 0) / 100)}
                    max={100}
                    step={5}
                    aria-label="Anonymity blur level"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="radar-caption" className="block text-xs font-semibold text-foreground">
                  Short caption
                </label>
                <input
                  id="radar-caption"
                  value={captionDraft}
                  maxLength={60}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  placeholder="What brings you here right now?"
                  className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
                />
                <div className="flex flex-wrap gap-1.5">
                  {CAPTION_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setCaptionDraft(idea)}
                      className="theme-motion rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-secondary-foreground hover:bg-secondary/80"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleSavePresence}
                className="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft"
              >
                <Check className="size-4" aria-hidden />
                <span>Save Presence</span>
              </button>
            </div>
          )}
        </section>

        {"offer" in poolMeta && poolMeta.offer?.active && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <TicketPercent className="size-4 shrink-0 text-primary" aria-hidden />
              <p className="truncate font-medium text-foreground">
                <span className="font-bold text-primary">{poolMeta.offer.discountLabel}</span>{" "}
                when matched visitors order together · {poolMeta.offer.title}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-bold text-primary">
              {poolMeta.offer.code}
            </span>
          </div>
        )}

        {pendingMatches.length > 0 && (
          <div className="space-y-2">
            {pendingMatches.map((m) => (
              <PendingMatchCard key={m.id} match={m} />
            ))}
          </div>
        )}

        {loadingPeers && peers.length === 0 ? (
          <div className="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
            <span>Checking who is checked in here…</span>
          </div>
        ) : peers.length === 0 ? (
          <div className="surface-card space-y-2 p-8 text-center">
            <h2 className="font-display text-lg font-bold text-foreground">
              Nobody else checked into {poolMeta.name} right now
            </h2>
            <p className="mx-auto max-w-sm text-sm text-muted-foreground">
              Presence is live only while visitors are checked in — no fake profiles, no expired
              posts. Invite others with a venue QR or try another space.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-2 text-sm font-medium">
              <Link to="/spaces" className="text-primary hover:underline">
                Switch or join space
              </Link>
              <Link to="/spaces" search={{ mode: "host" }} className="text-primary hover:underline">
                Host &amp; print QR →
              </Link>
            </div>
          </div>
        ) : null}

        {view === "swipe" && current && (
          <div className="mx-auto max-w-md space-y-3">
            <RadarCard
              key={current.id}
              peer={current}
              hiSent={Boolean(current.alreadySentByMe)}
              hiBusy={sendingHiId === current.id}
              onSayHi={handleSayHi}
              onPass={() => {
                setPassedIds((prev) => new Set([...prev, current.id]));
                setIndex((i) => Math.min(i, Math.max(0, peers.length - 2)));
              }}
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="theme-motion min-h-10 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
              >
                ← Previous
              </button>
              <span className="tabular-nums">
                {Math.min(index + 1, peers.length)} of {peers.length}
              </span>
              <button
                type="button"
                disabled={index >= peers.length - 1}
                onClick={() => setIndex((i) => Math.min(peers.length - 1, i + 1))}
                className="theme-motion min-h-10 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        )}

        {view === "grid" && peers.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {peers.map((p) => (
              <RadarGridCard
                key={p.id}
                peer={p}
                hiSent={Boolean(p.alreadySentByMe)}
                hiBusy={sendingHiId === p.id}
                onSayHi={handleSayHi}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
