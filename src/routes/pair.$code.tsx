import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Link2 } from "lucide-react";
import { claimPairingCode } from "@/lib/pairing.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";
import { SectionHeader } from "@/components/matchbox/SectionHeader";

export const Route = createFileRoute("/pair/$code")({
  head: () => ({
    meta: [
      { title: "Matchbox · Confirm device pairing" },
      {
        name: "description",
        content: "Confirm linking this phone to your existing anonymous Matchbox identity.",
      },
      { property: "og:title", content: "Matchbox · Confirm device pairing" },
      {
        property: "og:description",
        content: "Link this phone to your existing chats and contacts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ClaimPairPage,
});

function ClaimPairPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const claim = useServerFn(claimPairingCode);
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();

  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await claim({ data: { code, anonToken: anonToken || undefined } });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not link this device.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="px-6 pt-24 pb-28 max-w-md mx-auto text-center">
        <Check className="size-10 text-flare mx-auto mb-4" />
        <h1 className="font-display text-2xl mb-2">This device is linked</h1>
        <p className="text-sm text-ink-muted text-pretty">
          Your chats and contacts from the other phone are now here too.
        </p>
        <button
          onClick={() => navigate({ to: "/chats" })}
          className="mt-6 bg-flare text-night px-5 py-3 rounded-xl text-sm font-semibold font-display"
        >
          Open my chats
        </button>
      </section>
    );
  }

  return (
    <section className="px-6 pt-16 pb-28 max-w-md mx-auto">
      <SectionHeader
        eyebrow="Sync"
        title="Link this device?"
        subtitle="Only continue if you scanned this code from your own phone."
      />

      <div className="bg-embers ring-1 ring-flare/20 rounded-3xl p-6 text-center">
        <Link2 className="size-8 text-flare mx-auto mb-3" />
        <p className="font-display tracking-[0.3em] text-lg uppercase">{code}</p>
        <p className="text-xs text-ink-muted mt-3 text-pretty">
          This phone will join the same anonymous identity — same chats, same contacts, no account.
        </p>
        <div className="flex gap-2 mt-6">
          <button
            onClick={confirm}
            disabled={busy || !ready}
            className="flex-1 bg-flare text-night py-3 rounded-xl font-semibold text-sm font-display disabled:opacity-60"
          >
            {busy ? "Linking…" : ready ? "Link this device" : "Setting up…"}
          </button>
          <Link
            to="/chats"
            className="px-5 text-xs text-ink-muted uppercase tracking-widest flex items-center"
          >
            Cancel
          </Link>
        </div>
      </div>

      {error && (
        <p className="text-pulse text-xs mt-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
