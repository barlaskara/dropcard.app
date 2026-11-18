import { Link, useRouterState } from "@tanstack/react-router";
import { Flame, ScanLine, MessagesSquare, UserRound, Radar } from "lucide-react";
import { usePendingRequestCount } from "@/hooks/usePendingRequestCount";
import { cn } from "@/lib/utils";

export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pending = usePendingRequestCount();

  const items: {
    to: string;
    label: string;
    icon: typeof Flame;
    exact?: boolean;
    badge?: number;
    primary?: boolean;
  }[] = [
    { to: "/", label: "Drop", icon: Flame, exact: true },
    { to: "/radar", label: "Radar", icon: Radar },
    { to: "/scan", label: "Scan", icon: ScanLine, primary: true },
    { to: "/chats", label: "Chats", icon: MessagesSquare, badge: pending },
    { to: "/profile", label: "Profile", icon: UserRound },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/90 backdrop-blur-xl px-4 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] md:bottom-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[32rem] md:rounded-2xl md:border md:shadow-lift md:py-2.5 print:hidden"
    >
      <div className="mx-auto flex max-w-md items-end justify-between">
        {items.map((item) => {
          const isActive = item.exact
            ? pathname === item.to
            : pathname === item.to || pathname.startsWith(`${item.to}/`);
          const Icon = item.icon;

          if (item.primary) {
            return (
              <Link
                key={item.to}
                to={item.to as "/"}
                className="relative flex min-w-[3.25rem] flex-col items-center gap-1 px-2"
                aria-label="Scan a slip"
              >
                <span className="-mt-5 grid size-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lift ring-4 ring-background transition-transform active:scale-95">
                  <Icon className="size-5" strokeWidth={2.5} aria-hidden />
                </span>
                <span
                  className={cn(
                    "whitespace-nowrap text-[10px] font-semibold tracking-wide",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.to}
              to={item.to as "/"}
              className={cn(
                "theme-motion relative flex min-h-11 min-w-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden />
              {!!item.badge && (
                <span className="absolute top-1 right-2 size-2 rounded-full bg-destructive ring-2 ring-background" />
              )}
              <span className="whitespace-nowrap text-[10px] font-medium tracking-wide">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
