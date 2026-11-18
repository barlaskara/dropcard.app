<script setup lang="ts">
import { watch, onUnmounted } from "vue";
import { toast } from "vue-sonner";
import { apiPost } from "~/utils/api";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

type ChatRow = {
  id: string;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
};

const route = useRoute();
const router = useRouter();
const anonToken = useAnonToken();
const { ready } = useDeviceIdentity();

let seen: Map<string, string> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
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
      void router.push(`/chat/${chatId}`);
    };
  } catch {
    // ignore system notification errors
  }
}

async function tick() {
  try {
    const res = await apiPost<{ chats: ChatRow[] }>("/api/chats/list", {
      anonToken: anonToken.value || undefined,
    });
    if (!alive) return;

    const first = seen === null;
    if (first) seen = new Map();
    const map = seen!;

    for (const c of res.chats) {
      const prev = map.get(c.id);
      map.set(c.id, c.last_at);
      if (first || !c.last_body || c.last_from_me) continue;
      if (prev === c.last_at) continue;
      if (route.path === `/chat/${c.id}` && !document.hidden) continue;

      if (typeof document !== "undefined" && document.hidden) {
        void showSystemFallback(c.id, c.last_body);
      } else {
        toast("New message", {
          description: c.last_body,
          action: {
            label: "Open",
            onClick: () => void router.push(`/chat/${c.id}`),
          },
        });
      }
    }
  } catch {
    /* offline or not set up yet */
  }
}

watch(
  [ready, anonToken],
  ([isReady]) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!isReady) return;
    void tick();
    timer = setInterval(() => void tick(), 15000);
  },
  { immediate: true },
);

onUnmounted(() => {
  alive = false;
  if (timer) clearInterval(timer);
});
</script>

<template>
  <span class="hidden" aria-hidden="true" />
</template>
