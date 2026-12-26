import { ref, watch } from "vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useAuthed } from "~/composables/useAuthed";
import { useCopyFeedback } from "~/composables/useCopyFeedback";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { TTL_CONTACT_MY_CODE_MS } from "~/config/cacheTtls";
import {
  dedupeInflight,
  readViewCache,
  writeViewCache,
} from "~/utils/view-cache";

const MY_CODE_CACHE_PREFIX = "contacts:my-code:";

export function useMyContactCode() {
  const { authed, session } = useAuthed();
  const { ready, deviceId } = useDeviceIdentity();
  const { copied, copyText } = useCopyFeedback(1500);
  const isOnline = useOnlineStatus();

  const shortId = ref<string | null>(null);
  const url = ref("");
  let lastIdentityKey: string | null = null;
  const failed = ref(false);
  const failedOffline = ref(false);

  watch(
    [ready, deviceId, authed, () => session.value?.user?.id ?? null, isOnline],
    ([isReady, dId, isAuthed, uId, online], _prev, onCleanup) => {
      const identityKey = `${dId ?? ""}:${isAuthed && uId ? uId : "anon"}`;
      if (lastIdentityKey !== identityKey) {
        lastIdentityKey = identityKey;
        shortId.value = null;
        url.value = "";
        failed.value = false;
        failedOffline.value = false;
      }

      if (!isReady) return;
      if (!dId) {
        failed.value = true;
        failedOffline.value = false;
        return;
      }

      const cacheKey = `${MY_CODE_CACHE_PREFIX}${identityKey}`;
      const cached = readViewCache<string>(cacheKey, TTL_CONTACT_MY_CODE_MS);
      if (cached?.fresh && typeof window !== "undefined") {
        shortId.value = cached.data;
        url.value = `${window.location.origin}/n/${cached.data}`;
        failed.value = false;
        failedOffline.value = false;
        return;
      }
      if (shortId.value && url.value && cached) return;

      if (!online) {
        if (!shortId.value) {
          failed.value = true;
          failedOffline.value = true;
        }
        return;
      }
      let alive = true;
      onCleanup(() => {
        alive = false;
      });
      failed.value = false;
      failedOffline.value = false;
      dedupeInflight(cacheKey, () => apiClient.contacts.myCode())
        .then((res) => {
          writeViewCache(cacheKey, res.shortId);
          if (!alive) return;
          shortId.value = res.shortId;
          url.value = `${window.location.origin}/n/${res.shortId}`;
        })
        .catch(() => {
          if (alive && !shortId.value) {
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
