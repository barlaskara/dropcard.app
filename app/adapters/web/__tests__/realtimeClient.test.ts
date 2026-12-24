import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { createAdaptivePollingRealtimeClient } from "../realtimeClient";

describe("createAdaptivePollingRealtimeClient", () => {
  it("does not trigger onResumeSync or an immediate poll on initial online mount, only on offline->online transitions", async () => {
    vi.useFakeTimers();
    try {
      const client = createAdaptivePollingRealtimeClient();
      const isOnline = ref(true);
      const onPoll = vi.fn(async () => false);
      const onConnectedChange = vi.fn();
      const onResumeSync = vi.fn();

      const sub = client.subscribeChat({
        isOnline,
        onPoll,
        onConnectedChange,
        onResumeSync,
      });

      // Immediately after mount: no duplicate resume sync or immediate poll burst
      expect(onResumeSync).not.toHaveBeenCalled();
      expect(onPoll).not.toHaveBeenCalled();
      expect(onConnectedChange).toHaveBeenCalledWith(true);

      // Scheduled poll fires after active interval (2.5s ± 15% jitter)
      await vi.advanceTimersByTimeAsync(2_900);
      expect(onPoll).toHaveBeenCalledTimes(1);

      // Go offline then back online -> triggers onResumeSync + immediate poll
      isOnline.value = false;
      await nextTick();
      isOnline.value = true;
      await nextTick();
      expect(onResumeSync).toHaveBeenCalledTimes(1);
      expect(onPoll).toHaveBeenCalledTimes(2);

      sub.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
