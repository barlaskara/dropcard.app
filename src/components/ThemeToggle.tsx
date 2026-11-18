import { useEffect, useState } from "react";
import { Palette, Check } from "lucide-react";
import { useMatchbox } from "@/lib/matchbox/store";
import type { ThemeName } from "@/lib/matchbox/types";
import {
  THEMES,
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  normalizeThemeId,
} from "@/lib/theme";

export function ThemeToggle() {
  const { setTheme: setStoreTheme } = useMatchbox();
  const [theme, setTheme] = useState<ThemeName>("night");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const saved = normalizeThemeId(localStorage.getItem(THEME_STORAGE_KEY));
    setTheme(saved);
    applyDocumentTheme(saved);
    setStoreTheme(saved);
  }, [setStoreTheme]);

  function pick(id: ThemeName) {
    setTheme(id);
    setOpen(false);
    localStorage.setItem(THEME_STORAGE_KEY, id);
    applyDocumentTheme(id);
    setStoreTheme(id);
  }

  const active = THEMES.find((t) => t.id === theme) ?? THEMES[0]!;

  return (
    <div className="fixed top-3.5 right-4 z-50 print:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Switch theme"
        aria-label="Choose color theme"
        aria-expanded={open}
        className="theme-motion flex size-9 items-center justify-center rounded-full border border-border bg-card/90 text-primary shadow-soft backdrop-blur-md hover:border-primary/40 active:scale-95"
      >
        <Palette className="size-4" aria-hidden />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 -z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-44 rounded-2xl border border-border bg-card p-1.5 text-card-foreground shadow-lift">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pick(t.id)}
                className="theme-motion flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-foreground hover:bg-secondary"
              >
                <span
                  className="size-4 shrink-0 rounded-full border border-border"
                  style={{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }}
                />
                <span className="flex-1 text-left">{t.label}</span>
                {active.id === t.id && <Check className="size-3.5 text-primary" aria-hidden />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
