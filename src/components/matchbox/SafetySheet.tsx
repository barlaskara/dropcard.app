import { useEffect, useRef, useState } from "react";
import { Check, Flag, ShieldOff, X } from "lucide-react";
import { toast } from "sonner";
import { useMatchbox } from "@/lib/matchbox/store";
import { REPORT_REASONS, type ReportReason, type ReportTargetKind } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";

export function SafetyButton({
  className,
  label = "Report or block",
  compact = false,
  ...rest
}: {
  className?: string;
  label?: string;
  compact?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
      {...rest}
      className={cn(
        "theme-motion inline-flex items-center justify-center rounded-full border border-border text-xs font-medium text-muted-foreground hover:bg-surface-2 hover:text-foreground",
        compact ? "size-9" : "min-h-9 gap-1.5 px-3 py-1.5",
        className,
      )}
    >
      <Flag className="size-3.5" aria-hidden />
      {!compact && label}
    </button>
  );
}

/**
 * Report + block sheet. Reports are stored locally in this prototype — a real
 * deployment sends them to a moderation queue with signed evidence.
 */
export function SafetySheet({
  open,
  onClose,
  targetId,
  targetKind,
  targetLabel,
  onBlocked,
}: {
  open: boolean;
  onClose: () => void;
  targetId: string;
  targetKind: ReportTargetKind;
  targetLabel: string;
  onBlocked?: () => void;
}) {
  const { reportTarget, blockTarget, isBlocked } = useMatchbox();
  const [reason, setReason] = useState<ReportReason>("harassment");
  const [note, setNote] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [done, setDone] = useState(false);
  const firstRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      setDone(false);
      setNote("");
      setReason("harassment");
      setAlsoBlock(true);
      firstRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const blocked = isBlocked(targetId);

  const submit = () => {
    reportTarget({ targetId, targetKind, reason, note: note.trim() || undefined, blocked: alsoBlock });
    if (alsoBlock) {
      // Blocking removes the conversation, which unmounts this sheet — confirm with a toast.
      blockTarget(targetId, targetKind);
      toast.success("Reported and blocked", {
        description: "They can't reach you here any more, and the conversation was removed.",
      });
      onClose();
      onBlocked?.();
      return;
    }
    setDone(true);
  };

  const close = () => onClose();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={close}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Report ${targetLabel}`}
        className="animate-rise relative w-full max-w-md rounded-t-3xl border border-border bg-card text-card-foreground p-5 shadow-lift sm:rounded-3xl"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg leading-tight">
              {done ? "Thanks — that's handled" : "Report or block"}
            </h2>
            <p className="mt-1 truncate text-xs text-muted-foreground">{targetLabel}</p>
          </div>
          <button
            ref={firstRef}
            type="button"
            onClick={close}
            aria-label="Close"
            className="theme-motion -mr-1 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {done ? (
          <div className="mt-4 space-y-4">
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {alsoBlock
                ? "They can't reach you here any more, and the conversation was removed from this device."
                : "Your report was recorded. Nothing about it is shown to them."}
            </p>
            <button
              type="button"
              onClick={close}
              className="theme-motion min-h-12 w-full rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                What happened?
              </legend>
              {REPORT_REASONS.map((r) => (
                <label
                  key={r.id}
                  className={cn(
                    "theme-motion flex cursor-pointer items-start gap-3 rounded-xl border p-3",
                    reason === r.id ? "border-primary bg-primary/8" : "border-border hover:bg-surface-2",
                  )}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    className="mt-1 size-4 accent-[var(--color-primary)]"
                    checked={reason === r.id}
                    onChange={() => setReason(r.id)}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Anything to add (optional)
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 300))}
                rows={3}
                placeholder="Only you and moderation see this."
                className="mt-2 w-full resize-none rounded-xl border border-border bg-surface-2 p-3 text-sm outline-none focus:border-primary"
              />
            </label>

            {!blocked && (
              <label className="flex items-start gap-3 rounded-xl border border-border p-3">
                <input
                  type="checkbox"
                  checked={alsoBlock}
                  onChange={(e) => setAlsoBlock(e.target.checked)}
                  className="mt-1 size-4 accent-[var(--color-primary)]"
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <ShieldOff className="size-3.5" aria-hidden /> Also block them
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Hides them from Radar, closes the match, and removes the conversation here.
                  </span>
                </span>
              </label>
            )}

            <button
              type="button"
              onClick={submit}
              className="theme-motion min-h-13 w-full rounded-xl bg-primary px-5 py-4 text-base font-semibold text-primary-foreground shadow-soft"
            >
              {alsoBlock && !blocked ? "Report and block" : "Send report"}
            </button>
            <p className="text-center text-[11px] text-muted-foreground">
              Prototype: reports are stored on this device only. Production needs a moderation queue,
              rate limits and appeals.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
