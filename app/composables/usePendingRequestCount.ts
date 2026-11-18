import { ref, watch, onUnmounted } from "vue";
import { apiPost } from "~/utils/api";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

/** Number of pending incoming connect requests, polled slowly for the nav dot. */
export function usePendingRequestCount() {
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();
  const count = ref(0);

  let timer: ReturnType<typeof setInterval> | null = null;
  let alive = true;

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const load = () => {
    apiPost<{ requests: unknown[] }>("/api/contacts/list-requests", {
      anonToken: anonToken.value || undefined,
    })
      .then((r) => {
        if (alive) count.value = r.requests.length;
      })
      .catch(() => {});
  };

  watch(
    [ready, anonToken],
    ([isReady]) => {
      stop();
      if (!isReady) return;
      load();
      timer = setInterval(load, 20000);
    },
    { immediate: true },
  );

  onUnmounted(() => {
    alive = false;
    stop();
  });

  return count;
}
