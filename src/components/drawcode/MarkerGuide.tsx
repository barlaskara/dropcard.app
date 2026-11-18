import { useState } from "react";
import { ChevronDown, ChevronUp, FileText, NotebookPen, Sparkles } from "lucide-react";
import { DrawCodeSlipFrame, SampleDrawCodeDoodle } from "./DrawCodeSlipFrame";
import { cn } from "@/lib/utils";

interface MarkerGuideProps {
  defaultExpanded?: boolean;
  className?: string;
}

type MarkerTypeId = "box-tl" | "plain-box" | "four-corner";

const MARKER_TYPES: Array<{
  id: MarkerTypeId;
  badge: string;
  symbol: string;
  title: string;
  tagline: string;
  howTo: string;
  caption: string;
}> = [
  {
    id: "box-tl",
    badge: "Recommended",
    symbol: "□ + ◤",
    title: "1. Box + Top-Left Mark",
    tagline: "Best accuracy & instant angle lock",
    howTo:
      "Draw a closed square border (□) and mark only the top-left corner with a shaded triangle (◤), diagonal slash (/), or dot (●). Leave the other 3 corners empty.",
    caption: "□ Closed Box · ◤ Shaded Top-Left Corner (or Slash / or Dot ●)",
  },
  {
    id: "plain-box",
    badge: "Fastest",
    symbol: "□",
    title: "2. Plain Closed Box",
    tagline: "No corner mark needed",
    howTo:
      "Draw one connected square border around your doodle and leave all 4 corners clean. The scanner locks onto the box and checks all 4 rotations automatically.",
    caption: "□ Closed Square Border · Auto-checks 0° / 90° / 180° / 270°",
  },
  {
    id: "four-corner",
    badge: "Borderless",
    symbol: "○ + 3 ●",
    title: "3. 4-Corner Markers",
    tagline: "Classic dot-corner layout",
    howTo:
      "Draw a hollow Donut (○) or filled Square (■) at top-left, plus 3 solid circles (●) in the other corners — no outer frame lines required.",
    caption: "○ Hollow Donut (or ■ Square) Top-Left · 3 Solid Dots (●) in Other Corners",
  },
];

function PlainBoxPreview() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[240px] overflow-hidden rounded-xl border border-zinc-200 bg-white p-[7%] shadow-sm select-none">
      <div
        aria-label="Plain Closed Square Border Preview"
        className="relative h-full w-full border-[5px] border-zinc-950 bg-white"
      >
        <div className="absolute inset-[16%] flex items-center justify-center">
          <SampleDrawCodeDoodle />
        </div>
      </div>
    </div>
  );
}

function FourCornerPreview() {
  return (
    <div
      aria-label="4-Corner Markers Preview"
      className="relative mx-auto aspect-square w-full max-w-[240px] overflow-hidden rounded-xl border border-zinc-200 bg-white p-[9%] shadow-sm select-none"
    >
      <div className="relative h-full w-full">
        {/* Top-Left Hollow Donut (○) */}
        <span
          aria-label="Top-Left Hollow Donut Marker"
          className="absolute top-0 left-0 block size-[17%] rounded-full border-[4.5px] border-zinc-950 bg-white"
        />
        {/* Top-Right Solid Dot (●) */}
        <span
          aria-label="Top-Right Solid Dot Marker"
          className="absolute top-0 right-0 block size-[15%] rounded-full bg-zinc-950"
        />
        {/* Bottom-Right Solid Dot (●) */}
        <span
          aria-label="Bottom-Right Solid Dot Marker"
          className="absolute right-0 bottom-0 block size-[15%] rounded-full bg-zinc-950"
        />
        {/* Bottom-Left Solid Dot (●) */}
        <span
          aria-label="Bottom-Left Solid Dot Marker"
          className="absolute bottom-0 left-0 block size-[15%] rounded-full bg-zinc-950"
        />

        {/* Inner drawing zone */}
        <div className="absolute inset-[20%] flex items-center justify-center">
          <SampleDrawCodeDoodle />
        </div>
      </div>
    </div>
  );
}

export function MarkerGuide({ defaultExpanded = true, className = "" }: MarkerGuideProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [selectedType, setSelectedType] = useState<MarkerTypeId>("box-tl");

  const activeMarker =
    MARKER_TYPES.find((item) => item.id === selectedType) ?? MARKER_TYPES[0];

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
              <span className="font-mono text-primary">3 Marker Styles</span>
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Supports □+◤ Box+TL, □ Plain Box, and ○+3● 4-Corner slips.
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
          {/* Interactive Preview Switcher for All 3 Marker Types */}
          <div className="rounded-2xl border border-zinc-300 bg-[#faf7f0] p-4 text-zinc-900 shadow-inner">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-300 pb-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                <FileText className="size-3.5 text-zinc-900" aria-hidden />
                Physical Slip Format
              </span>
              <span className="font-mono text-[10px] font-semibold text-emerald-800">
                {activeMarker.badge} · 1:1 Scannable
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Paper slip marker styles"
              className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-zinc-300 bg-zinc-200/70 p-1"
            >
              {MARKER_TYPES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedType === m.id}
                  onClick={() => setSelectedType(m.id)}
                  className={cn(
                    "theme-motion flex min-h-9 flex-col items-center justify-center rounded-lg px-1.5 py-1 text-center",
                    selectedType === m.id
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-700 hover:bg-white/70",
                  )}
                >
                  <span className="font-mono text-[11px] font-bold leading-tight">{m.symbol}</span>
                  <span className="text-[9px] leading-tight opacity-85">{m.badge}</span>
                </button>
              ))}
            </div>

            {selectedType === "box-tl" && (
              <DrawCodeSlipFrame className="max-w-[240px]">
                <SampleDrawCodeDoodle />
              </DrawCodeSlipFrame>
            )}
            {selectedType === "plain-box" && <PlainBoxPreview />}
            {selectedType === "four-corner" && <FourCornerPreview />}

            <p className="mt-3 text-center font-mono text-[10px] leading-snug text-zinc-700">
              {activeMarker.caption}
            </p>
          </div>

          {/* All 3 Supported Marker Types Explained Clearly */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              All 3 Supported Marker Types
            </p>
            <div className="space-y-2 text-xs">
              {MARKER_TYPES.map((m) => {
                const isSelected = selectedType === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedType(m.id)}
                    className={cn(
                      "theme-motion block w-full rounded-xl border p-3 text-left",
                      isSelected
                        ? "border-primary/50 bg-primary/10"
                        : "border-border bg-secondary/50 hover:bg-secondary/80",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display font-bold text-foreground">{m.title}</p>
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-primary">
                        {m.symbol} · {m.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      {m.howTo}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Universal Drawing Tips */}
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">Keep Doodle Centered</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Draw your unique symbol in the middle with a clear white gap from the border walls
                or corner markers.
              </p>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-secondary/60 p-3">
              <p className="font-display font-bold text-foreground">Any Paper, Bold Pen</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Works on napkins, sticky notes, or receipts. Dark ink on light paper with even
                lighting scans fastest.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
            <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span>Draw your slip using any of the 3 styles, then point the camera or upload a photo.</span>
          </div>
        </div>
      )}
    </div>
  );
}
