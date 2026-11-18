import { useState } from "react";
import { ChevronDown, ChevronUp, FileText, NotebookPen, Sparkles } from "lucide-react";
import { DrawCodeSlipFrame, SampleDrawCodeDoodle } from "./DrawCodeSlipFrame";

interface MarkerGuideProps {
  defaultExpanded?: boolean;
  className?: string;
}

export function MarkerGuide({ defaultExpanded = true, className = "" }: MarkerGuideProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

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
              Paper Slip Guide · <span className="font-mono text-primary">□ Box + ◤ TL</span>
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Draw a square box, shade the top-left corner, and doodle inside.
            </p>
          </div>
        </div>

        <span className="p-1 text-muted-foreground">
          {isExpanded ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
        </span>
      </button>

      {isExpanded && (
        <div className="space-y-4 p-4 sm:p-5">
          {/* Canonical Paper Slip Preview */}
          <div className="rounded-2xl border border-zinc-300 bg-[#faf7f0] p-4 text-zinc-900 shadow-inner">
            <div className="mb-3 flex items-center justify-between border-b border-zinc-300 pb-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                <FileText className="size-3.5 text-zinc-900" aria-hidden />
                Physical Slip Format
              </span>
              <span className="font-mono text-[10px] font-semibold text-emerald-800">
                1:1 Scannable Box
              </span>
            </div>

            <DrawCodeSlipFrame>
              <SampleDrawCodeDoodle />
            </DrawCodeSlipFrame>

            <p className="mt-3 text-center font-mono text-[10px] text-zinc-700">
              □ Closed Square Box · ◤ Shaded Top-Left Corner (or Corner Dot ●)
            </p>
          </div>

          {/* 4 Concise Rules */}
          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">1. Draw a Closed Box (□)</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw one connected square border around your code so the scanner locks cleanly and
                ignores outside clutter.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">2. Mark Top-Left Corner (◤)</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Shade a small triangle (or draw a dark dot ●) inside the top-left corner only. Leave
                the other 3 corners empty.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">3. Doodle in the Center</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw your unique symbol inside the middle of the box, leaving a small gap from the
                border walls.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">4. Any Paper, Any Pen</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Works on napkins, sticky notes, or notebook paper. Legacy ○ + 3 ● slips still scan
                automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
            <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span>Draw your paper slip first, then point the camera or upload a photo.</span>
          </div>
        </div>
      )}
    </div>
  );
}
