import { computed, nextTick, onUnmounted, ref, watch, type Ref } from "vue";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { resolveAutoScrollAction } from "./chatScrollPolicy";

/**
 * Manages the mobile-keyboard-aware fixed chat flex shell, ResizeObserver
 * stick-to-bottom behavior, and input focus scroll alignment.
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

  let focusScrollTimer: ReturnType<typeof setTimeout> | null = null;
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
    shouldStickToBottom.value = distFromBottom < 80;
  }

  function handleInputFocus() {
    isInputFocused.value = true;
    shouldStickToBottom.value = true;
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
        scrollToBottom("auto");
      } else if (action === "smooth") {
        scrollToBottom("smooth");
      }
    },
  );

  onUnmounted(() => {
    alive = false;
    if (focusScrollTimer) clearTimeout(focusScrollTimer);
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
    chatContainerStyle,
    scrollToBottom,
    handleMessagesScroll,
    handleInputFocus,
    handleInputBlur,
  };
}
