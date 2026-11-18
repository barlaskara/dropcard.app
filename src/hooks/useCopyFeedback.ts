import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Shared copy-to-clipboard helper with transient boolean feedback & toast fallback.
 */
export function useCopyFeedback(resetDelayMs = 1800) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyText = useCallback(
    async (text: string, successToast?: string) => {
      if (!text) return false;
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        if (successToast) toast.success(successToast);
        if (timerRef.current !== null) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          setCopied(false);
          timerRef.current = null;
        }, resetDelayMs);
        return true;
      } catch {
        if (successToast) toast(text);
        return false;
      }
    },
    [resetDelayMs],
  );

  return { copied, copyText };
}
