import { ref, watch } from "vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";

export function useMyContactCode() {
  const anonToken = useAnonToken();
  const { authed, session } = useAuthed();
  const { ready, deviceId } = useDeviceIdentity();
  const { copied, copyText } = useCopyFeedback(1500);
  const isOnline = useOnlineStatus();

  const shortId = ref<string | null>(null);
  const url = ref("");
  const failed = ref(false);
  const failedOffline = ref(false);
  const lastIdentityKey = ref<string | null>(null);

  watch(
    [ready, deviceId, anonToken, authed, () => session.value?.user?.id ?? null, isOnline],
    ([isReady, dId, token, isAuthed, uId, online], _prev, onCleanup) => {
      const identityKey = `${dId ?? ""}:${isAuthed && uId ? uId : "anon"}`;
      if (lastIdentityKey.value !== identityKey) {
        lastIdentityKey.value = identityKey;
        shortId.value = null;
        url.value = "";
        failed.value = false;
        failedOffline.value = false;
      }

      if (!isReady) return;
      if (shortId.value && url.value) return;
      if (!dId) {
        failed.value = true;
        failedOffline.value = false;
        return;
      }
      if (!online) {
        failed.value = true;
        failedOffline.value = true;
        return;
      }
      let alive = true;
      onCleanup(() => {
        alive = false;
      });
      failed.value = false;
      failedOffline.value = false;
      apiClient.contacts
        .myCode({
          anonToken: token || undefined,
        })
        .then((res) => {
          if (!alive) return;
          shortId.value = res.shortId;
          url.value = `${window.location.origin}/n/${res.shortId}`;
        })
        .catch(() => {
          if (alive) {
            failed.value = true;
            failedOffline.value = !isOnline.value;
          }
        });
    },
    { immediate: true },
  );

  async function share() {
    if (!navigator.share) {
      void copyText(url.value, "Link copied");
      return;
    }
    try {
      await navigator.share({
        title: "Add me on DropNote",
        text: "Scan to connect",
        url: url.value,
      });
    } catch {
      /* dismissed */
    }
  }

  return {
    shortId,
    url,
    failed,
    failedOffline,
    isOnline,
    copied,
    copyText,
    share,
  };
}
