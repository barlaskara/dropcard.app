import { useState } from "react";
import { Hand, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { useMatchbox } from "@/lib/matchbox/store";
import type { Peer } from "@/lib/matchbox/types";
import { cn } from "@/lib/utils";
import { MatchCelebration } from "./MatchCelebration";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function HiButton({
  peerId,
  sent,
  busy = false,
  onSayHi,
  size = "md",
  className,
}: {
  peerId: string;
  sent: boolean;
  busy?: boolean;
  onSayHi?: (peerId: string) => void | Promise<void>;
  size?: "sm" | "md";
  className?: string;
}) {
  const { sendHi, peer } = useMatchbox();
  const [celebrate, setCelebrate] = useState<"mutual" | "pending" | null>(null);
  const target = peer(peerId);

  const handle = () => {
    if (onSayHi) {
      void onSayHi(peerId);
      return;
    }
    const { result } = sendHi(peerId);
    if (result === "no-balance") {
      toast.error("No Hi left", {
        description: "Unanswered Hi refunds 24 hours after you send it.",
      });
      return;
    }
    if (result === "sent") {
      toast.success("Hi sent!", { description: "Refunds in 24h if they don't answer." });
      return;
    }
    setCelebrate(result);
  };

  return (
    <>
      <button
        type="button"
        onClick={handle}
        disabled={sent || busy}
        className={cn(
          "theme-motion inline-flex items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground shadow-soft hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45",
          size === "sm" ? "min-h-10 w-full px-3 text-xs" : "min-h-12 px-5 text-sm",
          className,
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Hand className="size-4" aria-hidden />
        )}
        <span>{sent ? "Hi sent" : busy ? "Sending…" : "Say Hi"}</span>
      </button>
      {celebrate && target && (
        <MatchCelebration peer={target} variant={celebrate} onClose={() => setCelebrate(null)} />
      )}
    </>
  );
}

/** Deliberately heavier than Hi: outlined, requires writing a note. */
export function MessageRequestButton({ peer }: { peer: Peer }) {
  const { sendMessageRequest } = useMatchbox();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);

  const submit = () => {
    const { result } = sendMessageRequest(peer.id, note.trim());
    if (result === "no-balance") {
      toast.error("No Hi left to spend on a request.");
      return;
    }
    setOpen(false);
    setNote("");
    toast.success("Message request sent", {
      description: "They'll see your note and can open a chat directly.",
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="theme-motion inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/35 bg-primary/10 px-4 text-xs font-semibold text-primary hover:bg-primary/15"
        >
          <Mail className="size-4" aria-hidden />
          <span>Send a direct message note</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md border-border bg-card text-card-foreground">
        <DialogHeader>
          <DialogTitle className="font-display text-lg text-foreground">
            Direct note request
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            A direct request skips the mutual step and asks for a conversation. Keep it thoughtful
            — they can decline without any pressure.
          </DialogDescription>
        </DialogHeader>
        <label className="text-sm font-medium text-foreground" htmlFor="request-note">
          Your opening note
        </label>
        <Textarea
          id="request-note"
          value={note}
          maxLength={180}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          placeholder="I noticed your sketch at the cafe — would love to trade drawing tips."
          className="resize-none border-border bg-background text-foreground placeholder:text-muted-foreground/60"
        />
        <p className="text-xs text-muted-foreground tabular-nums">{note.length}/180 · costs 1 Hi</p>
        <DialogFooter className="gap-2 sm:gap-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="theme-motion min-h-11 rounded-xl border border-border px-4 text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={note.trim().length < 4}
            onClick={submit}
            className="theme-motion min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40"
          >
            Send request
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
