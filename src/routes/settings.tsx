import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { AppShell } from "@/components/matchbox/AppShell";
import { PWAInstallButton } from "@/components/matchbox/PWAInstallButton";
import { PushNotificationsCard } from "@/components/matchbox/PushNotificationsCard";
import { useMatchbox } from "@/lib/matchbox/store";
import { timeAgo } from "@/lib/matchbox/time";
import { THEMES, THEME_STORAGE_KEY, applyDocumentTheme } from "@/lib/theme";
import type { ThemeName } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Matchbox" },
      {
        name: "description",
        content: "Theme selection and honest notes about cryptographic on-device security and limits.",
      },
      { property: "og:title", content: "Settings — Matchbox" },
      { property: "og:description", content: "Themes, privacy notes, security architecture." },
    ],
  }),
  component: SettingsPage,
});

const NOTES: { title: string; body: string }[] = [
  {
    title: "Cryptographic identity keys",
    body: "Your identity is generated on this device. Where the browser supports Ed25519 and X25519 through Web Crypto, real non-extractable keys are used without transmitting private material.",
  },
  {
    title: "Zero-Account architecture",
    body: "All features (Radar, Spaces, Host Mode, Hand-Drawn Sparks, ephemeral messaging) are 100% accessible without registering or signing in. Email is only used optionally for multi-device recovery.",
  },
  {
    title: "Ephemerality & 48-Hour auto-burn",
    body: "Expiring messages and 48-hour spark drops automatically purge from device storage after burning out.",
  },
  {
    title: "Virtual spaces & Host Mode QR",
    body: "Presence ends when you leave a space or geofence — there is no permanent tracking or persistent location trail. Venues and campus spaces can print self-contained /join QR posters.",
  },
  {
    title: "DrawCode Hand-Drawn vision standard",
    body: "DrawCode slips use Donut (Top-Left) and 3 solid circles to lock onto hand-drawn paper notes from any 360° rotation with 3–5x consensus verification.",
  },
  {
    title: "Local abuse prevention",
    body: "Reporting and blocking work instantly on this device to protect your safety and immediately mute unwanted contacts.",
  },
];

function SettingsPage() {
  const { state, setTheme, unblockTarget } = useMatchbox();

  const pickTheme = (id: ThemeName) => {
    setTheme(id);
    applyDocumentTheme(id);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      // ignore
    }
  };

  return (
    <AppShell title="Settings" subtitle="Appearance and honest limits" back={{ to: "/profile" }}>
      <div className="space-y-6">
        <div className="space-y-3">
          <PWAInstallButton variant="card" />
          <PushNotificationsCard variant="card" />
        </div>

        <section className="surface-card space-y-3 p-5">
          <div>
            <h2 className="font-display text-lg font-bold">Theme System</h2>
            <p className="text-xs text-muted-foreground">
              Choose a high-contrast dark or daylight theme for indoor or outdoor scanning.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {THEMES.map((t) => {
              const active = state.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickTheme(t.id)}
                  className={cn(
                    "theme-motion flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold",
                    active
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
                  )}
                >
                  <span
                    className="size-4 shrink-0 rounded-full border border-border"
                    style={{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }}
                  />
                  <span className="flex-1 truncate text-left">{t.label}</span>
                  {active && <Check className="size-3.5 text-primary" aria-hidden />}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Blocked and reported
          </h2>
          {state.blocked.length === 0 && state.reports.length === 0 ? (
            <div className="surface-card p-5 text-sm text-muted-foreground">
              Nothing here. You can report or block from any conversation, radar peer, or scanned
              card.
            </div>
          ) : (
            <>
              {state.blocked.map((id) => (
                <div key={id} className="surface-card flex items-center gap-3 p-4">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{id}</span>
                  <button
                    type="button"
                    onClick={() => unblockTarget(id)}
                    className="theme-motion min-h-9 rounded-full border border-border px-3 text-xs font-medium hover:bg-surface-2 transition-colors"
                  >
                    Unblock
                  </button>
                </div>
              ))}
              {state.reports.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {state.reports.length} report{state.reports.length === 1 ? "" : "s"} recorded ·
                  last one {timeAgo(state.reports[0]!.at)}.
                </p>
              )}
            </>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Security &amp; Cryptographic Architecture
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {NOTES.map((n) => (
              <div key={n.title} className="surface-card space-y-1 p-5">
                <p className="text-sm font-semibold text-foreground">{n.title}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{n.body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
