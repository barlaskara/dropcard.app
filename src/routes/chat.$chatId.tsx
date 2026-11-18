import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUp, Clock, Lock, MapPin, PenTool, QrCode } from "lucide-react";
import { getChat, sendChatMessage, bindAnonToAccount } from "@/lib/chats.functions";
import { keepConnection } from "@/lib/contacts.functions";
import {
  mergeAndCacheMessages,
  readCachedMessages,
  removeCachedChat,
  type CachedChatMessage,
} from "@/lib/chat-cache";
import { supabase } from "@/integrations/supabase/client";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useAuthed } from "@/hooks/useAuthed";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { AppShell } from "@/components/matchbox/AppShell";
import { MatchOfferBanner } from "@/components/matchbox/MatchOfferBanner";
import { SafetyButton, SafetySheet } from "@/components/matchbox/SafetySheet";
import { DrawCodeSlipFrame } from "@/components/drawcode/DrawCodeSlipFrame";
import { SparkCodeModal } from "@/components/drawcode/SparkCodeModal";
import { hexToBytes } from "@/lib/drawcode";
import { useMatchbox } from "@/lib/matchbox/store";
import { clockTime } from "@/lib/matchbox/time";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/chat/$chatId")({
  head: () => ({
    meta: [{ title: "Chat — Matchbox" }, { name: "robots", content: "noindex" }],
  }),
  component: ChatPage,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Msg = CachedChatMessage;

type ChatState = {
  chat: {
    id: string;
    expires_at: string | null;
    bound: boolean;
    waiting_for_join: boolean;
    opener_message: string | null;
    short_id: string | null;
    label: string | null;
    doodle_hex: string | null;
    radius_m: number | null;
    location_label: string | null;
    kind: "note" | "contact";
    my_keep: boolean;
    their_keep: boolean;
    last_activity_at: string;
    peer_name?: string | null;
  };
  role: "a" | "b";
  messages: Msg[];
  paywall: boolean;
  suggestSync?: boolean;
};

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diff = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  if (diff <= 0) return "Expired";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Unified chat view for all Matchbox conversations (Paper Sparks, Quick QRs,
 * Radar mutual chats, and kept Contacts — anonymous or signed-in).
 *
 * Messages transfer over the database + Supabase Realtime and are stored
 * locally on-device for instant load and reduced server retention.
 */
function ChatPage() {
  const { chatId } = Route.useParams();
  const navigate = useNavigate();
  const fetchChat = useServerFn(getChat);
  const sendFn = useServerFn(sendChatMessage);
  const keep = useServerFn(keepConnection);
  const { state: matchboxState } = useMatchbox();

  const anonToken = useAnonToken();
  const { authed } = useAuthed();
  const { ready: deviceReady } = useDeviceIdentity();

  const [state, setState] = useState<ChatState | null>(null);
  const [error, setError] = useState<string | null>(() =>
    UUID_RE.test(chatId) ? null : "This chat link is no longer valid.",
  );
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [dismissedSync, setDismissedSync] = useState(false);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [slipModalOpen, setSlipModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const bottomRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const doodleBitmap = useMemo(() => {
    const hex = state?.chat.doodle_hex;
    if (!hex) return null;
    try {
      return hexToBytes(hex);
    } catch {
      return null;
    }
  }, [state?.chat.doodle_hex]);

  // Live 1-second tick for the header countdown timer while chat has an expiry
  useEffect(() => {
    if (!state?.chat.expires_at) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state?.chat.expires_at]);

  // Fetch chat metadata & sync messages into the on-device cache
  useEffect(() => {
    if (!UUID_RE.test(chatId) || !deviceReady) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    function stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    async function load() {
      try {
        const res = (await fetchChat({
          data: { chatId, anonToken: anonToken || undefined },
        })) as ChatState;
        if (!alive) return;
        const mergedMessages = mergeAndCacheMessages(chatId, res.messages, res.chat.expires_at);
        setState({ ...res, messages: mergedMessages });
        setError(null);
      } catch (e) {
        if (!alive) return;
        const cached = readCachedMessages(chatId);
        if (cached.length === 0) {
          removeCachedChat(chatId);
        }
        setError(e instanceof Error ? e.message : "Could not load chat.");
        stop();
      }
    }

    void load();
    timer = setInterval(() => void load(), realtimeActive ? 10_000 : 3_000);
    return () => {
      alive = false;
      stop();
    };
  }, [chatId, fetchChat, anonToken, deviceReady, realtimeActive]);

  // Supabase Realtime subscription for BOTH anonymous and signed-in users:
  // - Broadcast transfers messages instantly for anonymous + signed-in peers
  // - postgres_changes delivers DB inserts directly when authenticated
  useEffect(() => {
    if (!UUID_RE.test(chatId) || !deviceReady) return;

    const appendIncoming = (row: Msg | undefined) => {
      if (!row?.id || !row.body) return;
      const normalized: Msg = {
        id: row.id,
        sender_slot: row.sender_slot,
        body: row.body,
        created_at: row.created_at || new Date().toISOString(),
      };
      setState((prev) => {
        if (!prev) return prev;
        const merged = mergeAndCacheMessages(chatId, [normalized], prev.chat.expires_at);
        const joinedNow = normalized.sender_slot !== prev.role ? false : prev.chat.waiting_for_join;
        return {
          ...prev,
          chat: { ...prev.chat, waiting_for_join: joinedNow },
          messages: merged,
        };
      });
    };

    let channel = supabase
      .channel(`chat-live:${chatId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "message" }, ({ payload }) => {
        appendIncoming(payload as Msg | undefined);
      });

    if (authed) {
      channel = channel.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          appendIncoming(payload.new as Msg | undefined);
        },
      );
    }

    channel.subscribe((status) => {
      setRealtimeActive(status === "SUBSCRIBED");
    });

    channelRef.current = channel;

    return () => {
      setRealtimeActive(false);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [authed, chatId, deviceReady]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state?.messages.length]);

  async function handleSend() {
    if (sending || !state) return;
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    try {
      const res = await sendFn({ data: { chatId, anonToken: anonToken || undefined, body } });
      setDraft("");

      if (res?.message) {
        const sentMsg = res.message as Msg;
        setState((prev) => {
          if (!prev) return prev;
          const merged = mergeAndCacheMessages(chatId, [sentMsg], prev.chat.expires_at);
          return { ...prev, messages: merged };
        });

        // Push immediately over Supabase Realtime to connected peer (anonymous or signed-in)
        if (channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "message",
            payload: sentMsg,
          });
        }
      } else {
        const fresh = (await fetchChat({
          data: { chatId, anonToken: anonToken || undefined },
        })) as ChatState;
        const merged = mergeAndCacheMessages(chatId, fresh.messages, fresh.chat.expires_at);
        setState({ ...fresh, messages: merged });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setSending(false);
    }
  }

  if (error) {
    return (
      <AppShell title="Chat" back={{ to: "/chats" }} right={null}>
        <div className="surface-card space-y-3 p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Spark out</p>
          <h2 className="font-display text-xl font-bold">{error}</h2>
          <Link to="/chats" className="inline-block text-sm font-semibold text-primary hover:underline">
            Back to chats →
          </Link>
        </div>
      </AppShell>
    );
  }

  if (!state) {
    return (
      <AppShell title="Chat" back={{ to: "/chats" }} right={null}>
        <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
          Loading chat…
        </div>
      </AppShell>
    );
  }

  const waitingForJoin = state.chat.waiting_for_join;
  const peerLabel = state.chat.peer_name
    ? state.chat.peer_name
    : state.chat.kind === "contact"
      ? `Contact · ${chatId.slice(0, 4)}`
      : waitingForJoin
        ? state.chat.label ||
          (state.chat.short_id ? `Spark · ${state.chat.short_id.toUpperCase()}` : "Pending Spark")
        : state.chat.bound
          ? state.chat.label || "Matched Spark"
          : `Anonymous #${chatId.slice(0, 4)}`;

  const timerLabel =
    state.chat.kind === "note" && state.chat.expires_at
      ? formatCountdown(state.chat.expires_at, nowMs)
      : null;

  const headerSubtitle =
    state.chat.kind === "contact"
      ? realtimeActive
        ? "Kept contact · Live"
        : "Kept contact"
      : timerLabel
        ? waitingForJoin
          ? `Pending · expires in ${timerLabel}`
          : realtimeActive
            ? `Expires in ${timerLabel} · Live`
            : `Expires in ${timerLabel}`
        : waitingForJoin
          ? "Pending · waiting for scan"
          : "Active chat";

  const activePool = matchboxState.pools.find(
    (p) => p.id === matchboxState.presence.pool && p.offer?.active,
  );

  const headerActions = (
    <div className="flex items-center gap-1.5">
      {state.chat.kind === "note" && !waitingForJoin && (
        <button
          type="button"
          onClick={async () => {
            const res = await keep({
              data: {
                chatId,
                keep: !state.chat.my_keep,
                anonToken: anonToken || undefined,
              },
            });
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    chat: {
                      ...prev.chat,
                      kind: res.kind,
                      my_keep: res.my_keep,
                      their_keep: res.their_keep,
                      expires_at: res.kind === "contact" ? null : prev.chat.expires_at,
                    },
                  }
                : prev,
            );
          }}
          title={
            state.chat.my_keep
              ? "Waiting for them — tap to undo"
              : state.chat.their_keep
                ? "They want to keep this chat — tap to agree"
                : "Keep this chat permanently if both agree"
          }
          className={cn(
            "theme-motion rounded-xl px-2.5 py-1.5 text-xs font-semibold",
            state.chat.my_keep
              ? "border border-border bg-secondary text-muted-foreground"
              : state.chat.their_keep
                ? "animate-pulse bg-primary text-primary-foreground"
                : "border border-border bg-secondary text-foreground hover:bg-secondary/80",
          )}
        >
          {state.chat.my_keep ? "Keep ✓" : state.chat.their_keep ? "Accept Keep" : "Keep"}
        </button>
      )}

      {state.chat.kind === "note" && state.role === "a" && state.chat.short_id && (
        <button
          type="button"
          onClick={() => setSlipModalOpen(true)}
          className="grid size-8 place-items-center rounded-xl border border-border bg-secondary text-muted-foreground hover:text-foreground"
          title={state.chat.doodle_hex ? "Show Paper DrawCode & QR" : "Show Slip QR"}
          aria-label={state.chat.doodle_hex ? "Show Paper DrawCode & QR" : "Show Slip QR"}
        >
          {state.chat.doodle_hex ? (
            <PenTool className="size-4" aria-hidden />
          ) : (
            <QrCode className="size-4" aria-hidden />
          )}
        </button>
      )}

      <SafetyButton compact onClick={() => setSafetyOpen(true)} />
    </div>
  );

  return (
    <AppShell
      title={peerLabel}
      subtitle={headerSubtitle}
      back={{ to: "/chats" }}
      right={headerActions}
    >
      <div className="space-y-4 pb-24">
        <SafetySheet
          open={safetyOpen}
          onClose={() => setSafetyOpen(false)}
          targetId={chatId}
          targetKind="thread"
          targetLabel={peerLabel}
          onBlocked={() => {
            removeCachedChat(chatId);
            void navigate({ to: "/chats" });
          }}
        />

        {state.chat.radius_m && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              <MapPin className="size-3 text-primary" aria-hidden />
              <span>
                {state.chat.location_label ? `${state.chat.location_label} · ` : ""}
                {state.chat.radius_m >= 1000
                  ? `${state.chat.radius_m / 1000} km`
                  : `${state.chat.radius_m} m`}
              </span>
            </span>
          </div>
        )}

        {waitingForJoin && (
          <div className="surface-card space-y-3 border-amber-500/30 bg-amber-500/5 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-500 dark:text-amber-400">
              <Clock className="size-4 shrink-0" aria-hidden />
              <span>Pending Spark · Waiting for the other party to join</span>
            </div>
            <p className="leading-relaxed text-muted-foreground">
              {doodleBitmap
                ? "Hand out your paper slip or show this Paper DrawCode. As soon as someone scans it, they join this chat automatically."
                : "Show the QR code or share the link. As soon as someone scans it, they join this chat automatically."}
            </p>
            {doodleBitmap && (
              <div className="py-1">
                <DrawCodeSlipFrame bitmap={doodleBitmap} className="max-w-[180px]" />
              </div>
            )}
            {state.chat.short_id && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSlipModalOpen(true)}
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  {doodleBitmap ? (
                    <PenTool className="size-3.5" aria-hidden />
                  ) : (
                    <QrCode className="size-3.5" aria-hidden />
                  )}
                  <span>
                    {doodleBitmap ? "Expand Paper DrawCode / QR" : "Show shareable QR & link"}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {activePool && !waitingForJoin && (
          <MatchOfferBanner pool={activePool} contextId={chatId} />
        )}

        <div className="space-y-2.5">
          {state.messages.length === 0 && (
            <p className="py-10 text-center text-xs text-muted-foreground">
              {waitingForJoin
                ? "Leave a message now or wait until they scan and join."
                : "No messages yet. Say hello."}
            </p>
          )}
          {state.messages.map((m, idx) => {
            const mine = m.sender_slot === state.role;
            const isSecretNote =
              idx === 0 &&
              Boolean(state.chat.opener_message) &&
              m.sender_slot === "a" &&
              m.body.trim() === state.chat.opener_message?.trim();

            return (
              <div
                key={m.id}
                className={cn(
                  "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm",
                  mine
                    ? "ml-auto rounded-br-md bg-primary font-medium text-primary-foreground"
                    : "rounded-bl-md border border-border bg-card text-card-foreground",
                )}
              >
                {isSecretNote && (
                  <span
                    className={cn(
                      "mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider",
                      mine ? "text-primary-foreground/80" : "text-primary",
                    )}
                  >
                    <Lock className="size-2.5" aria-hidden />
                    <span>Secret note</span>
                  </span>
                )}
                <p className="text-pretty leading-relaxed">{m.body}</p>
                <span
                  className={cn(
                    "mt-1 block text-[10px] tabular-nums",
                    mine ? "text-primary-foreground/70" : "text-muted-foreground",
                  )}
                >
                  {clockTime(new Date(m.created_at).getTime())}
                </span>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {state.suggestSync && !state.chat.bound && !dismissedSync && (
          <div className="surface-card flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-xs text-muted-foreground">Sync across devices?</span>
            <div className="flex shrink-0 items-center gap-2">
              {authed ? (
                <button
                  type="button"
                  onClick={async () => {
                    await bindAnonToAccount({ data: { anonToken: anonToken || undefined } });
                    window.location.reload();
                  }}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                >
                  Sync
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate({ to: "/auth", search: { next: `/chat/${chatId}` } })}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                >
                  Save
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedSync(true)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="fixed bottom-[76px] left-0 right-0 z-20 px-4 md:bottom-24"
        >
          <div className="surface-card mx-auto flex max-w-md gap-2 bg-card/95 p-2 shadow-lift backdrop-blur-xl">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={500}
              placeholder="Write a message…"
              className="flex-1 border-0 bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-40"
              aria-label="Send"
            >
              <ArrowUp className="size-4" strokeWidth={3} />
            </button>
          </div>
        </form>
      </div>

      {state.chat.short_id && (
        <SparkCodeModal
          open={slipModalOpen}
          onClose={() => setSlipModalOpen(false)}
          shortId={state.chat.short_id}
          doodleHex={state.chat.doodle_hex}
          title={state.chat.label}
          message={state.chat.opener_message}
        />
      )}
    </AppShell>
  );
}
