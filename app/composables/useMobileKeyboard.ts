import { onMounted } from "vue";

let listenersBound = false;
let blurTimer: ReturnType<typeof setTimeout> | null = null;
let focusTimers: ReturnType<typeof setTimeout>[] = [];
let baselineHeight = 0;
let lastWidth = 0;

function clearFocusTimers() {
  for (const t of focusTimers) clearTimeout(t);
  focusTimers = [];
}

function isTextInputElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") {
    const type = (el as HTMLInputElement).type?.toLowerCase() || "text";
    return ![
      "checkbox",
      "radio",
      "button",
      "submit",
      "reset",
      "file",
      "range",
      "color",
      "image",
      "hidden",
    ].includes(type);
  }
  return false;
}

function isMobileOrTouchViewport(): boolean {
  if (typeof window === "undefined") return false;
  if (window.innerWidth < 1024) return true;
  return Boolean(window.matchMedia?.("(pointer: coarse)").matches);
}

export function useMobileKeyboard() {
  const isKeyboardOpen = useState<boolean>("dn-keyboard-open", () => false);
  const viewportHeight = useState<number | null>("dn-vv-height", () => null);
  const viewportOffsetTop = useState<number>("dn-vv-offset-top", () => 0);

  const syncViewport = () => {
    if (typeof window === "undefined") return;

    const vv = window.visualViewport;
    const currentWidth = vv ? vv.width : window.innerWidth;
    const currentHeight = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? Math.max(0, vv.offsetTop) : 0;
    const activeFocused = isTextInputElement(document.activeElement);

    if (baselineHeight === 0 || Math.abs(currentWidth - lastWidth) > 60) {
      baselineHeight = Math.max(currentHeight, window.innerHeight);
      lastWidth = currentWidth;
    } else if (!activeFocused && currentHeight > baselineHeight * 0.9) {
      baselineHeight = Math.max(baselineHeight, currentHeight, window.innerHeight);
    } else if (currentHeight > baselineHeight) {
      baselineHeight = currentHeight;
    }

    viewportHeight.value = Math.round(currentHeight);
    viewportOffsetTop.value = Math.round(offsetTop);

    if (!isMobileOrTouchViewport()) {
      isKeyboardOpen.value = false;
      return;
    }

    const heightDrop = baselineHeight - currentHeight;
    if (heightDrop > 110 || (activeFocused && heightDrop > 50)) {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      isKeyboardOpen.value = true;
    } else if (!activeFocused && heightDrop <= 80) {
      isKeyboardOpen.value = false;
    } else if (heightDrop <= 40) {
      isKeyboardOpen.value = false;
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    if (!isTextInputElement(e.target as Element | null)) return;
    if (blurTimer) {
      clearTimeout(blurTimer);
      blurTimer = null;
    }
    clearFocusTimers();
    syncViewport();
    focusTimers.push(setTimeout(syncViewport, 120));
    focusTimers.push(setTimeout(syncViewport, 280));
  };

  const handleFocusOut = () => {
    clearFocusTimers();
    if (blurTimer) clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      blurTimer = null;
      syncViewport();
      if (!isTextInputElement(document.activeElement)) {
        const vv = window.visualViewport;
        const currentHeight = vv ? vv.height : window.innerHeight;
        if (baselineHeight - currentHeight <= 90) {
          isKeyboardOpen.value = false;
        }
      }
    }, 90);
  };

  onMounted(() => {
    syncViewport();
    if (listenersBound) return;
    listenersBound = true;

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", syncViewport);
      vv.addEventListener("scroll", syncViewport);
    }
    window.addEventListener("resize", syncViewport);
    window.screen?.orientation?.addEventListener?.("change", () => {
      setTimeout(() => {
        baselineHeight = 0;
        syncViewport();
      }, 200);
    });
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
  });

  return {
    isKeyboardOpen,
    viewportHeight,
    viewportOffsetTop,
    syncViewport,
  };
}
