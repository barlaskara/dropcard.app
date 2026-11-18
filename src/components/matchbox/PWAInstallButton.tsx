import { useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "compact" | "card";
}

export function PWAInstallButton({ variant = "compact" }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  // Compact variant for AppShell TopBar (only shown when native prompt or iOS Safari applies)
  if (variant === "compact") {
    if (!isInstallable && !isIOS) return null;

    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void install();
            } else {
              setShowIOSGuide(true);
            }
          }}
          className="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/12 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
          title="Install Matchbox as an app"
        >
          <Download className="size-3.5" aria-hidden />
          <span>Install</span>
        </button>

        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  // Card variant for Profile & Settings
  return (
    <>
      <section className="surface-card p-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
            <Smartphone className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Install Matchbox App</p>
            <p className="text-xs text-muted-foreground">
              {isInstallable
                ? "Add to your home screen for instant scanning & push alerts."
                : isIOS
                  ? "Add Matchbox to your iPhone or iPad Home Screen."
                  : "Use your browser menu → Install app / Add to Home Screen."}
            </p>
          </div>
        </div>

        {(isInstallable || isIOS) && (
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                void install();
              } else {
                setShowIOSGuide(true);
              }
            }}
            className="theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft"
          >
            <Download className="size-3.5" aria-hidden />
            <span>{isIOS ? "How to install" : "Install"}</span>
          </button>
        )}
      </section>

      {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
    </>
  );
}

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Install on iPhone or iPad"
        className="animate-rise relative w-full max-w-sm rounded-t-3xl border border-border bg-card p-6 text-card-foreground shadow-lift sm:rounded-3xl space-y-4"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="theme-motion absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>

        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-bold">Install on iPhone / iPad</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Safari supports installing Matchbox straight to your Home Screen with full offline &amp;
            push notification support:
          </p>
        </div>

        <ol className="space-y-2.5 text-xs text-foreground">
          <li className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-2 p-3">
            <Share className="size-4 shrink-0 text-primary" aria-hidden />
            <span>
              1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-2 p-3">
            <Smartphone className="size-4 shrink-0 text-primary" aria-hidden />
            <span>
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="theme-motion min-h-11 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
