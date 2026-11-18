import { useState } from "react";
import { ChevronDown, ChevronUp, FileText, NotebookPen, Sparkles } from "lucide-react";
import { DrawCodeSlipFrame, SampleDrawCodeDoodle } from "./DrawCodeSlipFrame";
import { cn } from "@/lib/utils";

interface MarkerGuideProps {
  defaultExpanded?: boolean;
  className?: string;
}

type CornerAnchorStyle = "donut" | "square";

const CORNER_STYLES: Array<{
  id: CornerAnchorStyle;
  badge: string;
  symbol: string;
  title: string;
  howTo: string;
  caption: string;
}> = [
  {
    id: "donut",
    badge: "Recommended",
    symbol: "○ + 3 ●",
    title: "Hollow Donut Top-Left (○ + 3 ●)",
    howTo:
      "Draw a hollow Donut (○) with a clear white center in the top-left corner and 3 solid dark dots (●) in the other 3 corners.",
    caption: "○ Hollow Donut Top-Left · 3 Solid Dots (●) in Other Corners",
  },
  {
    id: "square",
    badge: "Alternative",
    symbol: "■ + 3 ●",
    title: "Filled Square Top-Left (■ + 3 ●)",
    howTo:
      "Prefer a solid corner mark? Draw a filled Square (■) in the top-left corner and 3 solid dark dots (●) in the other 3 corners.",
    caption: "■ Filled Square Top-Left · 3 Solid Dots (●) in Other Corners",
  },
];

export function MarkerGuide({ defaultExpanded = true, className = "" }: MarkerGuideProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [anchorStyle, setAnchorStyle] = useState<CornerAnchorStyle>("donut");

  const activeStyle =
    CORNER_STYLES.find((item) => item.id === anchorStyle) ?? CORNER_STYLES[0];

  return (
    <div className={`surface-card overflow-hidden ${className}`}>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        className="theme-motion flex w-full items-center justify-between gap-3 border-b border-border px-4 py-3 text-left hover:bg-secondary/50"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-1.5 text-emerald-500 dark:text-emerald-400">
            <NotebookPen className="size-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-xs font-bold tracking-wide text-foreground">
              Paper Slip Guide ·{" "}
              <span className="font-mono text-primary">4 Corners (○ + 3 ●)</span>
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Draw a Donut (○) or Square (■) top-left + 3 solid dots (●), then doodle inside.
            </p>
          </div>
        </div>

        <span className="p-1 text-muted-foreground">
          {isExpanded ? (
            <ChevronUp className="size-4" aria-hidden />
          ) : (
            <ChevronDown className="size-4" aria-hidden />
          )}
        </span>
      </button>

      {isExpanded && (
        <div className="space-y-4 p-4 sm:p-5">
          {/* Canonical 4-Corner Paper Slip Preview */}
          <div className="rounded-2xl border border-zinc-300 bg-[#faf7f0] p-4 text-zinc-900 shadow-inner">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-300 pb-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                <FileText className="size-3.5 text-zinc-900" aria-hidden />
                Physical Slip Format
              </span>
              <span className="font-mono text-[10px] font-semibold text-emerald-800">
                {activeStyle.badge} · 1:1 Scannable
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Top-left corner marker style"
              className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-300 bg-zinc-200/70 p-1"
            >
              {CORNER_STYLES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={anchorStyle === m.id}
                  onClick={() => setAnchorStyle(m.id)}
                  className={cn(
                    "theme-motion flex min-h-9 flex-col items-center justify-center rounded-lg px-2 py-1 text-center",
                    anchorStyle === m.id
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-700 hover:bg-white/70",
                  )}
                >
                  <span className="font-mono text-[11px] font-bold leading-tight">{m.symbol}</span>
                  <span className="text-[9px] leading-tight opacity-85">{m.badge}</span>
                </button>
              ))}
            </div>

            <DrawCodeSlipFrame anchorStyle={anchorStyle} className="max-w-[240px]">
              <SampleDrawCodeDoodle />
            </DrawCodeSlipFrame>

            <p className="mt-3 text-center font-mono text-[10px] leading-snug text-zinc-700">
              {activeStyle.caption}
            </p>
          </div>

          {/* 4 Concise Rules */}
          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">1. Top-Left Anchor (○ or ■)</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw a hollow Donut (○) — or a filled Square (■) — in the top-left corner so the
                scanner locks orientation instantly.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">2. 3 Solid Corner Dots (●)</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw 3 matching solid dark dots in the other corners in a rough square. No border
                lines needed!
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">3. Doodle in the Center</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw your unique symbol in the middle, leaving a clean white gap around each of the
                4 corner markers.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">4. Any Paper, Bold Pen</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Works on napkins, sticky notes, or receipts. Dark ink on light paper with even
                lighting scans fastest.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
            <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span>Draw your 4-corner slip first, then point the camera or upload a photo.</span>
          </div>
        </div>
      )}
    </div>
  );
}
