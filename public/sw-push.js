/* Dropnote Service Worker Push & Notification Handlers */

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "Dropnote",
    body: "You have a new message",
    url: "/chats",
    tag: "dropnote-chat",
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      payload = {
        title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
        body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
        url: typeof parsed.url === "string" && parsed.url ? parsed.url : payload.url,
        tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
      };
    }
  } catch {
    const text = event.data.text();
    if (text) payload.body = text;
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: payload.tag,
        renotify: true,
        data: { url: payload.url },
      }),
      (() => {
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("dropnote-notifications");
            bc.postMessage({ kind: "push-received", url: payload.url });
            bc.close();
          }
        } catch {
          // ignore BroadcastChannel errors
        }
        return Promise.resolve();
      })(),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || "/chats";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          client.postMessage({ kind: "navigate", url: targetUrl });
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
