import { onUnmounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import type { ContactRequestItemDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useNotifications } from "~/composables/useNotifications";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export type RequestRow = ContactRequestItemDto;

export function useContactRequests(onChanged?: () => void) {
  const anonToken = useAnonToken();
  const { ready } = useDeviceIdentity();
  const { pendingRequestsCount, requestsRevision, realtimeConnected, syncPendingRequests } =
    useNotifications();
  const isOnline = useOnlineStatus();

  const requests = ref<RequestRow[]>([]);
  const busy = ref<string | null>(null);
  let timer: ReturnType<typeof setInterval> | null = null;

  async function load() {
    if (!isOnline.value) return;
    const res = await apiClient.contacts.listRequests({
      anonToken: anonToken.value || undefined,
    });
    requests.value = res.requests;
    pendingRequestsCount.value = res.requests.length;
  }

  watch(
    [ready, anonToken, requestsRevision],
    ([isReady]) => {
      if (!isReady) return;
      load().catch(() => {});
    },
    { immediate: true },
  );

  watch(
    [ready, realtimeConnected, isOnline],
    ([isReady, isConnected, online]) => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (!isReady || isConnected || !online) return;
      timer = setInterval(() => load().catch(() => {}), 15_000);
    },
    { immediate: true },
  );

  onUnmounted(() => {
    if (timer) clearInterval(timer);
  });

  async function answer(req: RequestRow, accept: boolean) {
    if (!isOnline.value) {
      toast.error("You are currently offline. Connect to respond to this request.");
      return;
    }
    busy.value = req.id;
    try {
      const res = await apiClient.contacts.respond({
        requestId: req.id,
        accept,
        anonToken: anonToken.value || undefined,
      });
      await load();
      await syncPendingRequests();
      onChanged?.();
      if (accept && res?.chatId) {
        toast.success("Request accepted — opening chat");
        await navigateTo(`/chat/${res.chatId}`);
      } else if (!accept) {
        toast.success("Request declined");
      }
    } catch (err) {
      toast.error(sanitizeErrorMessage(err, "Could not update request."));
    } finally {
      busy.value = null;
    }
  }

  return {
    requests,
    busy,
    answer,
  };
}
