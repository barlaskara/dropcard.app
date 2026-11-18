import { ref, onUnmounted } from "vue";
import { toast } from "vue-sonner";

/**
 * Shared copy-to-clipboard helper with transient boolean feedback & toast fallback.
 */
export function useCopyFeedback(resetDelayMs = 1800) {
  const copied = ref(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  onUnmounted(() => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  });

  async function copyText(text: string, successToast?: string): Promise<boolean> {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      copied.value = true;
      if (successToast) toast.success(successToast);
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        copied.value = false;
        timer = null;
      }, resetDelayMs);
      return true;
    } catch {
      if (successToast) toast(text);
      return false;
    }
  }

  return { copied, copyText };
}
