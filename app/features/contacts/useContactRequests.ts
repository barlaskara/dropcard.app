import { onUnmounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import type { ContactRequestItemDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useNotifications } from "~/composables/useNotifications";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export type RequestRow = ContactRequestItemDto;

export function useContactRequests(onChanged?: () => void) {
  const { ready } = useDeviceIdentity();
  const { pendingRequests, realtimeConnected, syncPendingRequests } = useNotifications();
  const isOnline = useOnlineStatus();

  const busy = ref<string | null>(null);
  let timer: ReturnType<typeof setInterval> | null = null;

  watch(
    ready,
    (isReady) => {
      if (!isReady) return;
      void syncPendingRequests();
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
      timer = setInterval(() => {
        void syncPendingRequests({ force: true });
      }, 15_000);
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
      });
      await syncPendingRequests({ force: true });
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
    requests: pendingRequests,
    busy,
    answer,
  };
}
