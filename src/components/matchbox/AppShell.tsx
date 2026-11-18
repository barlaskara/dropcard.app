import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useMatchbox, HI_ALLOWANCE } from "@/lib/matchbox/store";
import { PWAInstallButton } from "./PWAInstallButton";
import { cn } from "@/lib/utils";

export function HiBalanceChip({ className }: { className?: string }) {
  const { hiBalance } = useMatchbox();
  return (
    <Link
      to="/radar"
      className={cn(
        "theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground tabular-nums hover:bg-secondary/80",
        className,
      )}
      title="Hi allowance — each Hi costs 1 and refunds after 24h if unanswered"
    >
      <span className="font-mono font-semibold text-primary">
        {hiBalance}/{HI_ALLOWANCE}
      </span>
      <span className="text-muted-foreground">Hi</span>
    </Link>
  );
}

export function TopBar({
  title,
  subtitle,
  right,
  back,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  back?: { to: string; label?: string };
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
      <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-3.5 pb-3 pr-16">
        {back && (
          <Link
            to={back.to}
            className="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">{back.label ?? "Back"}</span>
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-lg font-bold leading-tight text-foreground">
            {title}
          </h1>
          {subtitle && (
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PWAInstallButton variant="compact" />
          {right}
        </div>
      </div>
    </header>
  );
}

export function AppShell({
  title,
  subtitle,
  back,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: { to: string; label?: string };
  right?: ReactNode;
  children: ReactNode;
  hideNav?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <TopBar
        title={title}
        {...(subtitle ? { subtitle } : {})}
        {...(back ? { back } : {})}
        right={right === undefined ? <HiBalanceChip className="hidden xs:inline-flex" /> : right}
      />
      <main className="mx-auto w-full max-w-4xl px-4 pb-28 pt-5">{children}</main>
    </div>
  );
}
