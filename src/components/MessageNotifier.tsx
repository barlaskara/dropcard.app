import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useRouterState, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { listMyChats } from "@/lib/chats.functions";
import { useAnonToken } from "@/hooks/useAnonToken";
import { useDeviceIdentity } from "@/hooks/useDeviceIdentity";

type ChatRow = {
  id: string;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
};

/**
 * In-app & background-tab notifications:
 * - While the tab is focused, shows a tappable toast.
 * - While hidden/minimized (when granted), fires a Service Worker notification.
 */
export function MessageNotifier() {
  const fetchChats = useServerFn(listMyChats);
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const seen = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    if (!ready) return;
    let alive = true;

    async function showSystemFallback(chatId: string, body: string) {
      if (typeof window === "undefined" || !("Notification" in window)) return;
      if (Notification.permission !== "granted") return;
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.showNotification("New message on Matchbox", {
              body: body.slice(0, 140),
              icon: "/icon-192.png",
              badge: "/icon-192.png",
              tag: `chat-${chatId}`,
              data: { url: `/chat/${chatId}` },
            });
            return;
          }
        }
        const n = new Notification("New message on Matchbox", {
          body: body.slice(0, 140),
          icon: "/icon-192.png",
          tag: `chat-${chatId}`,
        });
        n.onclick = () => {
          window.focus();
          void navigate({ to: "/chat/$chatId", params: { chatId } });
        };
      } catch {
        // ignore system notification errors
      }
    }

    async function tick() {
      try {
        const res = (await fetchChats({ data: { anonToken: anonToken || undefined } })) as {
          chats: ChatRow[];
        };
        if (!alive) return;

        const first = seen.current === null;
        if (first) seen.current = new Map();
        const map = seen.current!;

        for (const c of res.chats) {
          const prev = map.get(c.id);
          map.set(c.id, c.last_at);
          if (first || !c.last_body || c.last_from_me) continue;
          if (prev === c.last_at) continue;
          if (pathRef.current === `/chat/${c.id}` && !document.hidden) continue;

          if (typeof document !== "undefined" && document.hidden) {
            void showSystemFallback(c.id, c.last_body);
          } else {
            toast("New message", {
              description: c.last_body,
              action: {
                label: "Open",
                onClick: () => navigate({ to: "/chat/$chatId", params: { chatId: c.id } }),
              },
            });
          }
        }
      } catch {
        /* offline or not set up yet — retry on the next tick */
      }
    }

    void tick();
    const id = setInterval(tick, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ready, anonToken, fetchChats, navigate]);

  return null;
}
