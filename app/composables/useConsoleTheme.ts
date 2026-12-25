import { computed } from "vue";
import {
  CONSOLE_THEME_STORAGE_KEY,
  THEMES,
  type ConsoleThemePreference,
} from "@dropnote/ui/tokens";

let mediaListenerAttached = false;
let storageListenerAttached = false;

function readSavedPreference(): ConsoleThemePreference {
  if (typeof localStorage === "undefined") return "system";
  try {
    const raw = localStorage.getItem(CONSOLE_THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // ignore storage errors
  }
  return "system";
}

function resolveMode(pref: ConsoleThemePreference): "light" | "dark" {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

function applyConsoleTheme(mode: "light" | "dark"): void {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  html.classList.remove(
    "dark",
    "light",
    "theme-console-light",
    "theme-console-dark",
    ...THEMES.map((t) => `theme-${t.id}`),
  );
  html.classList.add(`theme-console-${mode}`, mode);
  html.dataset.theme = `console-${mode}`;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", mode === "dark" ? "#111113" : "#f8f9fa");
  }
}

export function useConsoleTheme() {
  const preferenceState = useState<ConsoleThemePreference>(
    "dropnote.console.theme_pref",
    () => "system",
  );
  const resolvedState = useState<"light" | "dark">(
    "dropnote.console.theme_mode",
    () => "dark",
  );

  const preference = computed<ConsoleThemePreference>(() => preferenceState.value);
  const resolvedMode = computed<"light" | "dark">(() => resolvedState.value);

  function sync(pref: ConsoleThemePreference) {
    preferenceState.value = pref;
    const mode = resolveMode(pref);
    resolvedState.value = mode;
    applyConsoleTheme(mode);
  }

  function initConsoleTheme() {
    if (!import.meta.client) return;
    sync(readSavedPreference());

    if (!mediaListenerAttached && typeof window !== "undefined" && window.matchMedia) {
      mediaListenerAttached = true;
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", () => {
        if (preferenceState.value === "system") {
          sync("system");
        }
      });
    }

    if (!storageListenerAttached && typeof window !== "undefined") {
      storageListenerAttached = true;
      window.addEventListener("storage", (e) => {
        if (e.key === CONSOLE_THEME_STORAGE_KEY) {
          sync(readSavedPreference());
        }
      });
    }
  }

  function setConsoleTheme(next: ConsoleThemePreference) {
    if (import.meta.client && typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(CONSOLE_THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
    sync(next);
  }

  function cycleConsoleTheme() {
    const order: ConsoleThemePreference[] = ["system", "light", "dark"];
    const idx = order.indexOf(preferenceState.value);
    setConsoleTheme(order[(idx + 1) % order.length]!);
  }

  return {
    preference,
    resolvedMode,
    initConsoleTheme,
    setConsoleTheme,
    cycleConsoleTheme,
  };
}
