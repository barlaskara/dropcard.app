import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Copy, Printer, Share2, MessageCircle, UserPlus, Check } from "lucide-react";
import { CountdownBadge } from "@/components/CountdownBadge";
import { useServerFn } from "@tanstack/react-start";
import { claimQrNote } from "@/lib/sparks.functions";
import { resolveScannedCode, requestContact } from "@/lib/contacts.functions";
import { getAnonToken } from "@/lib/anon";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { QRCodeView } from "@/components/matchbox/QRCodeView";
import { SparkCodeDisplay } from "@/components/drawcode/SparkCodeModal";
import { SectionHeader } from "@/components/matchbox/SectionHeader";

export const Route = createFileRoute("/n/$shortId")({
  head: ({ params }) => ({
    meta: [
      { title: `Matchbox · ${params.shortId}` },
      { name: "description", content: "Open this matchbox spark." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotePage,
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex items-center justify-center px-6 text-center">
      <div>
        <p className="text-flare text-xs uppercase tracking-widest mb-2">Burnt out</p>
        <h1 className="font-display text-2xl mb-3">{error instanceof Error ? error.message : "Something went wrong"}</h1>
        <Link to="/" className="text-flare underline underline-offset-4">
          Drop a new spark →
        </Link>
      </div>
    </div>
  ),
});

type Resolved = {
  kind: "note" | "contact";
  mine: boolean;
  displayName: string | null;
  message: string | null;
  label: string | null;
  doodleHex: string | null;
  expiresAt: string | null;
};

function NotePage() {
  const { shortId } = Route.useParams();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const { copied, copyText } = useCopyFeedback(1500);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [sent, setSent] = useState(false);

  const claim = useServerFn(claimQrNote);
  const resolveCode = useServerFn(resolveScannedCode);
  const connect = useServerFn(requestContact);
  const { ready } = useDeviceIdentity();

  useEffect(() => {
    setUrl(`${window.location.origin}/n/${shortId}`);
  }, [shortId]);

  // A personal contact code and a note code share the same link shape —
  // resolve which one this is before offering an action.
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    resolveCode({ data: { shortId, anonToken: getAnonToken() || undefined } })
      .then((info) => {
        if (alive) setResolved(info as Resolved);
      })
      .catch((e: unknown) => {
        if (alive) setErr(e instanceof Error ? e.message : "Could not read that code.");
      });
    return () => {
      alive = false;
    };
  }, [resolveCode, shortId, ready]);

  async function openChat() {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await claim({ data: { shortId, anonToken: getAnonToken() } });
      navigate({ to: "/chat/$chatId", params: { chatId: res.chatId } });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not open chat.");
    } finally {
      setBusy(false);
    }
  }

  async function sendConnect() {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await connect({ data: { shortId, anonToken: getAnonToken() || undefined } });
      if (res.status === "connected" && res.chatId) {
        navigate({ to: "/chat/$chatId", params: { chatId: res.chatId } });
        return;
      }
      setSent(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not send the request.");
    } finally {
      setBusy(false);
    }
  }

  function copy() {
    void copyText(url);
  }

  async function share() {
    if (!navigator.share) {
      copy();
      return;
    }
    try {
      await navigator.share({ title: "Matchbox spark", text: "Scan to chat", url });
    } catch {
      /* dismissed */
    }
  }

  function print() {
    window.print();
  }

  // ---- Personal contact code opened as a link -----------------------------
  if (resolved?.kind === "contact" && !resolved.mine) {
    return (
      <section className="px-6 pt-16 pb-28 max-w-md mx-auto">
        {sent ? (
          <div className="text-center">
            <Check className="size-10 text-flare mx-auto mb-4" />
            <h1 className="font-display text-2xl mb-2">Request sent</h1>
            <p className="text-sm text-ink-muted text-pretty">
              Once they accept, the chat shows up in your contacts — with no countdown.
            </p>
            <Link
              to="/chats"
              className="mt-6 inline-flex bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
            >
              Go to chats
            </Link>
          </div>
        ) : (
          <>
            <SectionHeader
              eyebrow="Personal code"
              title="Connect with this person?"
              subtitle="Contacts have no countdown — the chat stays as long as you keep talking."
            />
            <div className="bg-embers ring-1 ring-flare/20 rounded-3xl p-6 text-center">
              <UserPlus className="size-8 text-flare mx-auto mb-3" />
              <p className="font-display text-lg">
                {resolved.displayName ?? `Someone · ${shortId}`}
              </p>
              <button
                onClick={sendConnect}
                disabled={busy}
                className="mt-6 w-full bg-flare text-night py-3 rounded-xl font-semibold text-sm font-display disabled:opacity-60"
              >
                {busy ? "Sending…" : "Send connect request"}
              </button>
            </div>
          </>
        )}
        {err && (
          <p className="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
            {err}
          </p>
        )}
      </section>
    );
  }

  const isMyContactCode = resolved?.kind === "contact" && resolved.mine;
  const expiresAt =
    resolved?.expiresAt ?? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  return (
    <section className="px-6 pt-16 pb-28">
      <div className="max-w-md mx-auto">
        {resolved === null && !err ? (
          <div className="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center">
            <div className="size-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-xs font-medium text-muted-foreground">Loading spark…</p>
          </div>
        ) : resolved?.kind === "note" && resolved.doodleHex ? (
          <SparkCodeDisplay
            shortId={shortId}
            doodleHex={resolved.doodleHex}
            title={resolved.label}
            message={resolved.message}
          />
        ) : (
          <>
            <div className="relative bg-ink text-night rounded-[32px] p-8 shadow-2xl flex flex-col items-center overflow-hidden">
              <div className="grain-overlay absolute inset-0" />
              <div className="absolute top-4 left-1/2 -translate-x-1/2 w-12 h-1 bg-night/10 rounded-full" />

              <div className="mb-5 text-center mt-2">
                <p className="font-display text-xl uppercase tracking-tighter">Matchbox · {shortId}</p>
                <p className="text-[10px] uppercase font-medium text-night/40 tracking-[0.2em] mt-1">
                  {isMyContactCode ? "Personal · permanent" : "Ephemeral · 48h"}
                </p>
              </div>

              <div className="mb-7">
                <QRCodeView value={url || `https://matchbox.local/n/${shortId}`} size={240} />
              </div>

              <p className="font-display text-sm text-night/60 mb-1 break-all text-center">{url}</p>
            </div>

            <div className="flex gap-2 mt-4">
              <button
                onClick={copy}
                className="flex-1 bg-embers text-ink py-2.5 rounded-xl text-sm font-medium ring-1 ring-white/10 flex items-center justify-center gap-2"
              >
                <Copy className="size-4" />
                {copied ? "Copied" : "Copy link"}
              </button>
              <button
                onClick={share}
                className="flex-1 bg-embers text-ink py-2.5 rounded-xl text-sm font-medium ring-1 ring-white/10 flex items-center justify-center gap-2"
              >
                <Share2 className="size-4" />
                Share
              </button>
              <button
                onClick={print}
                className="bg-embers text-ink py-2.5 px-3 rounded-xl text-sm font-medium ring-1 ring-white/10"
                aria-label="Print"
              >
                <Printer className="size-4" />
              </button>
            </div>
          </>
        )}

        {err && (
          <p className="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
            {err}
          </p>
        )}

        {!isMyContactCode && (
          <>
            <button
              onClick={openChat}
              disabled={busy}
              className="mt-4 w-full bg-flare text-night py-3.5 rounded-xl font-semibold flex items-center justify-center gap-2 ring-2 ring-flare/20 hover:ring-flare/40 transition-all font-display disabled:opacity-60"
            >
              <MessageCircle className="size-4" />
              {busy ? "Opening…" : "Open the chat"}
            </button>

            <div className="mt-6 text-center">
              <CountdownBadge expiresAt={expiresAt} />
            </div>
          </>
        )}

        <p className="text-center text-[11px] text-ink-dim mt-6 leading-relaxed">
          {isMyContactCode
            ? "This is your personal code. Anyone who scans it asks to become a contact — no countdown once you accept."
            : resolved?.doodleHex
              ? "Show the Paper DrawCode (or switch to QR Code). Anyone who scans joins an anonymous 48h chat."
              : "Show this screen, or share the link. Anyone who scans joins an anonymous chat."}
        </p>
      </div>
    </section>
  );
}
