import React from 'react';
import { Printer, CheckCircle } from 'lucide-react';
import { hexToBytes } from '@/lib/drawcode';
import { DrawCodeSlipFrame, SampleDrawCodeDoodle } from './DrawCodeSlipFrame';

interface PrintableDropCardProps {
  shortId: string;
  message: string;
  title?: string;
  bitmapHex?: string;
  packedHex?: string;
  isVerified?: boolean;
  onPrint?: () => void;
}

export function PrintableDropCard({
  shortId,
  message,
  title = 'MATCHBOX SPARK',
  bitmapHex,
  packedHex,
  isVerified = true,
  onPrint,
}: PrintableDropCardProps) {
  function handlePrint() {
    if (onPrint) onPrint();
    else window.print();
  }

  const hex = bitmapHex || packedHex;
  const bitmapBytes = hex ? hexToBytes(hex) : null;

  return (
    <div className="bg-[#faf7f0] text-zinc-900 rounded-2xl p-5 border border-zinc-300 shadow-2xl max-w-sm mx-auto text-left relative overflow-hidden font-sans space-y-4">
      {/* Top row */}
      <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-900">
          {title}
        </span>
        <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-600">
          {isVerified && (
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
              <CheckCircle className="size-3" aria-hidden /> Verified
            </span>
          )}
          <span aria-hidden>·</span>
          <span className="font-bold text-zinc-500">#{shortId}</span>
        </div>
      </div>

      {/* Message */}
      <p className="text-sm font-medium text-zinc-800 italic leading-relaxed line-clamp-3">
        "{message}"
      </p>

      {/* Canonical Scannable DrawCode Frame (same 1:1 format & dimensions as MarkerGuide) */}
      <DrawCodeSlipFrame bitmap={bitmapBytes}>
        <SampleDrawCodeDoodle />
      </DrawCodeSlipFrame>

      {/* Footer Instructions */}
      <div className="flex items-center justify-between pt-3 border-t border-zinc-200 text-[11px] text-zinc-500">
        <span className="font-mono text-[10px]">Burns out in 48 hours</span>
        <button
          type="button"
          onClick={handlePrint}
          className="flex items-center gap-1.5 font-bold text-zinc-900 bg-amber-400 hover:bg-amber-300 px-3 py-1.5 rounded-lg text-xs transition-all shadow-xs active:scale-95"
        >
          <Printer className="size-3.5" />
          Print / Save Card
        </button>
      </div>
    </div>
  );
}
