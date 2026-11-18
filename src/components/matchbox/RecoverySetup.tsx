import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MailCheck, ShieldCheck } from "lucide-react";
import { checkRecoveryEmail } from "@/lib/identity/identity";

export function RecoverySetup({
  email,
  onSave,
}: {
  email?: string | undefined;
  onSave: (email: string) => void;
}) {
  const [value, setValue] = useState(email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(!!email);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = checkRecoveryEmail(value);
    if (!check.ok) {
      setError(check.reason ?? "Try another address.");
      setSaved(false);
      return;
    }
    setError(null);
    setSaved(true);
    onSave(value.trim().toLowerCase());
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="surface-card space-y-3 p-5">
        <label htmlFor="recovery-email" className="block text-sm font-medium">
          Recovery email (optional)
        </label>
        <input
          id="recovery-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
          placeholder="you@gmail.com"
          aria-invalid={!!error}
          aria-describedby="recovery-help"
          className="min-h-12 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus-visible:border-ring"
        />
        <p id="recovery-help" className="text-xs text-muted-foreground">
          Only well-known providers are accepted. Your address is used for account recovery and to
          make bulk fake accounts costly — it is not shown to anyone.
        </p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        {saved && !error && (
          <p className="inline-flex items-center gap-2 text-xs text-primary">
            <MailCheck className="size-4" aria-hidden /> Recovery saved on this device.
          </p>
        )}
        <button
          type="submit"
          className="theme-motion min-h-12 w-full rounded-xl border border-border bg-surface-2 text-sm font-semibold hover:bg-surface"
        >
          {saved ? "Update recovery" : "Save recovery email"}
        </button>
      </form>

      <div className="surface-card space-y-2.5 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          <span>Full Account &amp; Realtime Sync</span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Upgrade with an email &amp; password anytime to sync your existing anonymous Sparks,
          hosted pools, and instant Supabase Realtime chats across devices.
        </p>
        <Link
          to="/auth"
          search={{ next: "/profile" }}
          className="theme-motion inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
        >
          Create Account or Sign In
        </Link>
      </div>
    </div>
  );
}
