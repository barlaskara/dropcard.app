import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  ScriptOnce,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { BottomNav } from "@/components/BottomNav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { DeviceIdentityBoot } from "@/components/DeviceIdentityBoot";
import { MessageNotifier } from "@/components/MessageNotifier";
import { OfflineIndicator } from "@/components/matchbox/OfflineIndicator";
import { OnboardingGate } from "@/components/matchbox/OnboardingGate";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { MatchboxProvider } from "@/lib/matchbox/store";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-night px-6">
      <div className="max-w-md text-center">
        <p className="text-flare font-display text-sm uppercase tracking-widest mb-2">Lost spark</p>
        <h1 className="font-display text-4xl text-ink mb-3">This note doesn't exist.</h1>
        <p className="text-ink-muted text-sm mb-6">
          It may have expired, been claimed, or never existed at all.
        </p>
        <a
          href="/"
          className="inline-flex items-center justify-center rounded-xl bg-flare text-night px-5 py-2.5 text-sm font-semibold"
        >
          Drop a new one
        </a>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-night px-6">
      <div className="max-w-md text-center">
        <h1 className="font-display text-2xl text-ink">Something burned out.</h1>
        <p className="mt-2 text-sm text-ink-muted">Try again, or head back home.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="rounded-xl bg-flare text-night px-4 py-2 text-sm font-semibold"
          >
            Try again
          </button>
          <a
            href="/"
            className="rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-ink"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no",
      },
      { title: "Matchbox — Spark a connection" },
      {
        name: "description",
        content:
          "Drop a digital note. Scan, chat, meet. Zero account, ephemeral by design — sparks fade in 48 hours.",
      },
      { name: "theme-color", content: "#09090b" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Matchbox" },
      { property: "og:title", content: "Matchbox — Spark a connection" },
      {
        property: "og:description",
        content: "Anonymous icebreakers for festivals, bars, and the real world.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Matchbox — Spark a connection" },
      {
        name: "twitter:description",
        content: "Anonymous icebreakers for festivals, bars, and the real world.",
      },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0b714283-243d-4376-bd04-3d473aea28bd/id-preview-07bd2725--835d16cd-bb29-44fc-aa38-ce8dedb5f1c7.lovable.app-1780911354008.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0b714283-243d-4376-bd04-3d473aea28bd/id-preview-07bd2725--835d16cd-bb29-44fc-aa38-ce8dedb5f1c7.lovable.app-1780911354008.png" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap",
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <ScriptOnce>{`(function(){try{var v=localStorage.getItem('matchbox-theme')||'night';if(v==='dark')v='night';if(v==='light')v='paper';var d=(v==='night'||v==='ember'||v==='brutal');document.documentElement.classList.add('theme-'+v,d?'dark':'light');}catch(e){document.documentElement.classList.add('theme-night','dark');}})();`}</ScriptOnce>
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    void import("virtual:pwa-register")
      .then(({ registerSW }) => {
        registerSW({
          immediate: true,
          onRegisterError: () => {
            navigator.serviceWorker.register("/sw-push.js").catch(() => {});
          },
        });
      })
      .catch(() => {
        navigator.serviceWorker.register("/sw-push.js").catch(() => {});
      });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <MatchboxProvider>
        <div className="min-h-screen bg-night text-ink font-sans">
          <ThemeToggle />
          <DeviceIdentityBoot />
          <MessageNotifier />
          <OfflineIndicator />
          <OnboardingGate>
            <div className="pb-24 print:pb-0">
              <Outlet />
            </div>
            <BottomNav />
          </OnboardingGate>
          <Toaster position="top-center" />
        </div>
      </MatchboxProvider>
    </QueryClientProvider>
  );
}
