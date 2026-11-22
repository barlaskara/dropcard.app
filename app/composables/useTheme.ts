import { computed } from "vue";
import { useMatchbox } from "~/composables/useMatchbox";
import {
  DEFAULT_THEME,
  LEGACY_THEME_STORAGE_KEY,
  THEMES,
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  clearSavedTheme,
  getThemeMeta,
  normalizeThemeId,
  readSavedTheme,
  writeSavedTheme,
} from "~/utils/theme";
import type { ThemeName } from "~~/shared/matchbox/types";

let storageListenerAttached = false;

/**
 * Shared client & SSR theme state so ThemeToggle, Settings, bootstrap,
 * and device wipe all read and mutate the exact same source of truth.
 */
export function useTheme() {
  const themeState = useState<ThemeName>("dropnote.theme", () => DEFAULT_THEME);
  const { setTheme: setStoreTheme } = useMatchbox();

  const theme = computed<ThemeName>(() => themeState.value);
  const activeTheme = computed(() => getThemeMeta(themeState.value));

  function syncResolvedTheme(next: ThemeName) {
    const normalized = normalizeThemeId(next);
    themeState.value = normalized;
    setStoreTheme(normalized);
    applyDocumentTheme(normalized);
  }

  function initTheme() {
    if (!import.meta.client) return;
    const saved = readSavedTheme();
    syncResolvedTheme(saved);

    if (!storageListenerAttached && typeof window !== "undefined") {
      storageListenerAttached = true;
      window.addEventListener("storage", (e) => {
        if (e.key === THEME_STORAGE_KEY || e.key === LEGACY_THEME_STORAGE_KEY) {
          syncResolvedTheme(readSavedTheme());
        }
      });
    }
  }

  function selectTheme(id: ThemeName) {
    const next = normalizeThemeId(id);
    writeSavedTheme(next);
    syncResolvedTheme(next);
  }

  function resetTheme() {
    clearSavedTheme();
    syncResolvedTheme(DEFAULT_THEME);
  }

  return {
    theme,
    activeTheme,
    themes: THEMES,
    initTheme,
    selectTheme,
    resetTheme,
  };
}
