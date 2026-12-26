import { computed, nextTick, onUnmounted, ref, watch, type Ref } from "vue";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { resolveAutoScrollAction } from "./chatScrollPolicy";

const STICK_TO_BOTTOM_PX = 80;
const JUMP_TO_BOTTOM_THRESHOLD_PX = 180;
const FLOATING_DAY_HIDE_MS = 1200;

/**
 * Manages the mobile-keyboard-aware fixed chat flex shell, ResizeObserver
 * stick-to-bottom behavior, floating date pill tracking, jump-to-latest state,
 * and input focus scroll alignment.
 */
export function useChatScroll(options: {
  chatId: Ref<string>;
  messageCount: Ref<number>;
  latestMessageKey: Ref<string | null>;
  isPrepending?: Ref<boolean>;
}) {
  const { isKeyboardOpen, viewportHeight, viewportOffsetTop, syncViewport } =
    useMobileKeyboard();

  const messagesContainerRef = ref<HTMLDivElement | null>(null);
  const inputRef = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const isInputFocused = ref(false);
  const shouldStickToBottom = ref(true);
  const showJumpToBottom = ref(false);
  const unseenBelowCount = ref(0);
  const activeFloatingDayLabel = ref("");
  const floatingDayVisible = ref(false);

  let focusScrollTimer: ReturnType<typeof setTimeout> | null = null;
  let floatingDayTimer: ReturnType<typeof setTimeout> | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let alive = true;

  const chatContainerStyle = computed(() => {
    if (viewportHeight.value !== null && (isKeyboardOpen.value || viewportOffsetTop.value > 0)) {
      return {
        top: `${viewportOffsetTop.value}px`,
        height: `${viewportHeight.value}px`,
      };
    }
    return {
      top: "0px",
      height: "100dvh",
    };
  });

  function clearFloatingDayTimer() {
    if (floatingDayTimer) {
      clearTimeout(floatingDayTimer);
      floatingDayTimer = null;
    }
  }

  function updateFloatingDay(el: HTMLDivElement) {
    if (el.scrollTop <= 40) {
      floatingDayVisible.value = false;
      activeFloatingDayLabel.value = "";
      clearFloatingDayTimer();
      return;
    }
    const dividers = el.querySelectorAll<HTMLElement>("[data-day-label]");
    if (dividers.length === 0) {
      floatingDayVisible.value = false;
      return;
    }
    const containerTop = el.getBoundingClientRect().top;
    let currentLabel = "";
    for (const divider of dividers) {
      const label = divider.dataset.dayLabel ?? "";
      if (!label) continue;
      if (divider.getBoundingClientRect().top <= containerTop + 36) {
        currentLabel = label;
      } else {
        break;
      }
    }
    if (!currentLabel) {
      currentLabel = dividers[0]?.dataset.dayLabel ?? "";
    }
    if (currentLabel) {
      activeFloatingDayLabel.value = currentLabel;
      floatingDayVisible.value = true;
      clearFloatingDayTimer();
      floatingDayTimer = setTimeout(() => {
        floatingDayTimer = null;
        if (!alive) return;
        floatingDayVisible.value = false;
      }, FLOATING_DAY_HIDE_MS);
    }
  }

  function scrollToBottom(behavior: ScrollBehavior = "auto") {
    void nextTick(() => {
      const run = () => {
        if (options.isPrepending?.value) return;
        const el = messagesContainerRef.value;
        if (!el) return;
        if (behavior === "smooth") {
          el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        } else {
          el.scrollTop = el.scrollHeight;
        }
      };
      if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(run);
      } else {
        run();
      }
    });
  }

  function handleMessagesScroll() {
    const el = messagesContainerRef.value;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distFromBottom < STICK_TO_BOTTOM_PX;
    shouldStickToBottom.value = atBottom;
    showJumpToBottom.value = distFromBottom > JUMP_TO_BOTTOM_THRESHOLD_PX;
    if (atBottom && unseenBelowCount.value > 0) {
      unseenBelowCount.value = 0;
    }
    updateFloatingDay(el);
  }

  function notifyIncomingWhileScrolledUp() {
    if (!shouldStickToBottom.value) {
      unseenBelowCount.value += 1;
    }
  }

  function jumpToBottom() {
    unseenBelowCount.value = 0;
    shouldStickToBottom.value = true;
    showJumpToBottom.value = false;
    floatingDayVisible.value = false;
    clearFloatingDayTimer();
    scrollToBottom("smooth");
  }

  function handleInputFocus() {
    isInputFocused.value = true;
    shouldStickToBottom.value = true;
    unseenBelowCount.value = 0;
    showJumpToBottom.value = false;
    syncViewport();
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    scrollToBottom("auto");
    if (focusScrollTimer) clearTimeout(focusScrollTimer);
    focusScrollTimer = setTimeout(() => {
      focusScrollTimer = null;
      if (!alive) return;
      syncViewport();
      if (typeof window !== "undefined" && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
      if (isInputFocused.value || shouldStickToBottom.value) {
        scrollToBottom("auto");
      }
    }, 220);
  }

  function handleInputBlur() {
    isInputFocused.value = false;
  }

  watch(messagesContainerRef, (el, _prev, onCleanup) => {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (!el || typeof ResizeObserver === "undefined") return;
    resizeObserver = new ResizeObserver(() => {
      if (isInputFocused.value || isKeyboardOpen.value || shouldStickToBottom.value) {
        scrollToBottom("auto");
      }
    });
    resizeObserver.observe(el);
    onCleanup(() => {
      resizeObserver?.disconnect();
      resizeObserver = null;
    });
  });

  watch(isKeyboardOpen, (open) => {
    if (open && (isInputFocused.value || shouldStickToBottom.value)) {
      if (typeof window !== "undefined" && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
      scrollToBottom("auto");
    }
  });

  let prevChatId = options.chatId.value;
  let prevCount = options.messageCount.value;
  let prevLatestKey = options.latestMessageKey.value;

  watch(
    [options.chatId, options.messageCount, options.latestMessageKey],
    ([chatId, count, latestKey]) => {
      if (chatId !== prevChatId) {
        unseenBelowCount.value = 0;
        showJumpToBottom.value = false;
        activeFloatingDayLabel.value = "";
        floatingDayVisible.value = false;
        clearFloatingDayTimer();
      }

      const action = resolveAutoScrollAction({
        chatId,
        prevChatId,
        count,
        prevCount,
        latestKey,
        prevLatestKey,
        isPrepending: Boolean(options.isPrepending?.value),
        shouldStickToBottom: shouldStickToBottom.value,
        isInputFocused: isInputFocused.value,
      });

      prevChatId = chatId;
      prevCount = count;
      prevLatestKey = latestKey;

      if (action === "auto") {
        shouldStickToBottom.value = true;
        showJumpToBottom.value = false;
        unseenBelowCount.value = 0;
        scrollToBottom("auto");
      } else if (action === "smooth") {
        unseenBelowCount.value = 0;
        scrollToBottom("smooth");
      }
    },
  );

  onUnmounted(() => {
    alive = false;
    if (focusScrollTimer) clearTimeout(focusScrollTimer);
    clearFloatingDayTimer();
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  });

  return {
    isKeyboardOpen,
    messagesContainerRef,
    inputRef,
    isInputFocused,
    shouldStickToBottom,
    showJumpToBottom,
    unseenBelowCount,
    activeFloatingDayLabel,
    floatingDayVisible,
    chatContainerStyle,
    scrollToBottom,
    jumpToBottom,
    notifyIncomingWhileScrolledUp,
    handleMessagesScroll,
    handleInputFocus,
    handleInputBlur,
  };
}
