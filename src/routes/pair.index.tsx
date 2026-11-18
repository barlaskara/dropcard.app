import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Smartphone, RefreshCw } from "lucide-react";
import { createPairingCode, getPairingStatus } from "@/lib/pairing.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { QRCodeView } from "@/components/matchbox/QRCodeView";
import { SectionHeader } from "@/components/matchbox/SectionHeader";

export const Route = createFileRoute("/pair/")({
  head: () => ({
    meta: [
      { title: "Matchbox · Link another device" },
      {
        name: "description",
        content:
          "Scan one code to carry your Matchbox chats and contacts to a second phone — no account required.",
      },
      { property: "og:title", content: "Matchbox · Link another device" },
      {
        property: "og:description",
        content: "Pair a second phone to the same anonymous identity in three steps.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PairPage,
});

function PairPage() {
  const create = useServerFn(createPairingCode);
  const status = useServerFn(getPairingStatus);
  const anonToken = useAnonToken();
  const { ready, deviceId } = useDeviceIdentity();

  const [code, setCode] = useState<string | null>(null);
  const [pairUrl, setPairUrl] = useState<string | null>(null);
  const [state, setState] = useState<"waiting" | "paired" | "expired" | "error">("waiting");
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!ready || !deviceId) return;
    let alive = true;
    setCode(null);
    setPairUrl(null);
    setState("waiting");
    setError(null);
    create({ data: { anonToken: anonToken || undefined } })
      .then((res) => {
        if (!alive) return;
        setCode(res.code);
        setPairUrl(`${window.location.origin}/pair/${res.code}`);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setState("error");
        setError(e instanceof Error ? e.message : "Could not create a pairing code.");
      });
    return () => {
      alive = false;
    };
  }, [create, anonToken, ready, deviceId, nonce]);

  useEffect(() => {
    if (!code || state !== "waiting") return;
    let alive = true;
    const id = setInterval(() => {
      status({ data: { code } })
        .then((res) => {
          if (!alive) return;
          if (res.status === "paired") setState("paired");
          else if (res.status === "expired") setState("expired");
        })
        .catch(() => {});
    }, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [code, state, status]);

  return (
    <section className="px-6 pt-16 pb-28 max-w-md mx-auto">
      <SectionHeader
        eyebrow="Sync"
        title="Link another device"
        subtitle="Carry your chats and contacts to a second phone. Still no account needed."
      />

      {state === "paired" ? (
        <div className="bg-embers ring-1 ring-flare/20 rounded-3xl p-8 text-center">
          <Check className="size-10 text-flare mx-auto mb-4" />
          <h2 className="font-display text-xl mb-2">Devices linked</h2>
          <p className="text-sm text-ink-muted text-pretty">
            Your other phone now sees the same chats and contacts. Both devices keep working
            independently.
          </p>
          <Link
            to="/chats"
            className="mt-6 inline-flex bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
          >
            Back to chats
          </Link>
        </div>
      ) : (
        <>
          <ol className="space-y-2 mb-6">
            {[
              "Open Matchbox on the other phone.",
              "Point its camera at this code, or type it under Scan.",
              "Confirm the link — your chats appear there instantly.",
            ].map((step, i) => (
              <li key={step} className="flex gap-3 items-start">
                <span className="font-display text-[10px] text-flare tabular-nums mt-1">
                  0{i + 1}
                </span>
                <span className="text-sm text-ink-muted text-pretty">{step}</span>
              </li>
            ))}
          </ol>

          <div className="bg-embers ring-1 ring-white/5 rounded-3xl p-6 flex flex-col items-center">
            {pairUrl ? (
              <QRCodeView value={pairUrl} size={224} />
            ) : (
              <div className="size-56 bg-ink rounded-2xl p-3 flex items-center justify-center">
                <div className="size-full rounded-xl animate-pulse bg-ink/20" />
              </div>
            )}

            {code && (
              <p className="font-display tracking-[0.35em] text-lg mt-4 uppercase">{code}</p>
            )}

            <p className="text-[11px] text-ink-dim text-center mt-3 leading-relaxed text-pretty">
              {state === "expired"
                ? "This code expired. Generate a new one."
                : "Valid for 10 minutes, usable once. Anyone with this code can read these chats — only show it to your own device."}
            </p>

            <div className="mt-4 flex items-center gap-2 text-[10px] uppercase tracking-widest text-ink-muted">
              {state === "waiting" ? (
                <>
                  <Smartphone className="size-3.5 text-flare animate-pulse" />
                  Waiting for the other device…
                </>
              ) : null}
            </div>

            <button
              onClick={() => setNonce((n) => n + 1)}
              className="mt-4 w-full bg-night/40 ring-1 ring-white/10 py-2.5 rounded-xl text-xs text-ink-muted flex items-center justify-center gap-2"
            >
              <RefreshCw className="size-3.5" /> New code
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
