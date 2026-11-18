import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Share2, Check } from "lucide-react";
import { getMyContactCode } from "@/lib/contacts.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useCopyFeedback } from "@/hooks/useCopyFeedback";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { QRCodeView } from "./QRCodeView";

interface MyContactCodeProps {
  /** When embedded inside a dialog/sheet, skips outer card chrome & title. */
  embedded?: boolean;
}

/**
 * The device's permanent personal QR. Scanning it sends a connect request —
 * once accepted, the two sides get a chat with no countdown.
 */
export function MyContactCode({ embedded = false }: MyContactCodeProps) {
  const fetchCode = useServerFn(getMyContactCode);
  const anonToken = useAnonToken();
  const { ready, deviceId } = useDeviceIdentity();
  const { copied, copyText } = useCopyFeedback(1500);

  const [shortId, setShortId] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!deviceId) {
      setFailed(true);
      return;
    }
    let alive = true;
    setFailed(false);
    fetchCode({ data: { anonToken: anonToken || undefined } })
      .then((res) => {
        if (!alive) return;
        setShortId(res.shortId);
        setUrl(`${window.location.origin}/n/${res.shortId}`);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchCode, anonToken, ready, deviceId]);

  const copy = () => {
    void copyText(url, "Link copied");
  };

  async function share() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: "Add me on Matchbox", text: "Scan to connect", url });
    } catch {
      /* dismissed */
    }
  }

  return (
    <div
      className={
        embedded
          ? "flex flex-col items-center"
          : "surface-card rounded-3xl p-6 flex flex-col items-center"
      }
    >
      {!embedded && (
        <>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-1">
            Your code
          </p>
          <h3 className="font-display text-lg font-bold text-foreground mb-4">Scan to add me</h3>
        </>
      )}

      {url ? (
        <QRCodeView value={url} size={208} />
      ) : failed ? (
        <div className="size-52 rounded-2xl border border-border bg-surface-2 p-4 flex items-center justify-center">
          <p className="text-xs text-muted-foreground text-center leading-relaxed">
            Could not generate your contact code right now. Try reloading the page.
          </p>
        </div>
      ) : (
        <div className="size-52 rounded-2xl border border-border bg-surface-2 p-3 flex items-center justify-center">
          <div className="size-full rounded-xl animate-pulse bg-border/40" />
        </div>
      )}

      {shortId && (
        <p className="font-mono tracking-[0.28em] text-sm mt-3 text-muted-foreground uppercase">
          {shortId}
        </p>
      )}

      <p className="text-xs text-muted-foreground text-center mt-2 text-pretty leading-relaxed">
        Permanent — no countdown. Anyone who scans this can send a request; once you accept, the
        chat stays open.
      </p>

      <div className="flex gap-2 mt-4 w-full">
        <button
          type="button"
          onClick={share}
          disabled={!url}
          className="theme-motion flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-xs font-display flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Share2 className="size-3.5" aria-hidden /> Share
        </button>
        <button
          type="button"
          onClick={copy}
          disabled={!url}
          className="theme-motion flex-1 min-h-11 rounded-xl border border-border bg-surface-2 text-xs font-medium text-foreground flex items-center justify-center gap-2 hover:bg-surface-2/80 disabled:opacity-50"
        >
          {copied ? <Check className="size-3.5 text-emerald-500" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
