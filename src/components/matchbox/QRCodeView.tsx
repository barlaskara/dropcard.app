import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

/**
 * Renders a real scannable QR for a payload URL.
 * Drop QRs encode a *stable slot URL*, never the message text itself.
 */
export function QRCodeView({
  value,
  size = 220,
  className,
  label,
}: {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => setSrc(null));
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div className={cn("inline-flex flex-col items-center gap-2", className)}>
      <div
        className="grid place-items-center rounded-xl border border-border bg-white p-3"
        style={{ width: size, height: size }}
      >
        {src ? (
          <img src={src} alt={label ?? "QR code"} width={size - 24} height={size - 24} />
        ) : (
          <div className="size-full animate-pulse rounded-md bg-muted" />
        )}
      </div>
      {label && <p className="text-xs text-muted-foreground">{label}</p>}
    </div>
  );
}
