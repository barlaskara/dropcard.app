import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { bindAnonToAccount } from "@/lib/chats.functions";
import { getAnonToken } from "@/lib/anon";
import { Mail, Lock, CheckCircle2 } from "lucide-react";

// NOTE: The 6-digit OTP code flow is preserved in `src/routes/auth.otp.tsx.bak`
// for future use once a verified sender domain is configured.

const search = z.object({ next: z.string().optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: (s) => search.parse(s),
  head: () => ({
    meta: [
      { title: "Matchbox · Sign in" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup";

function AuthPage() {
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const bind = useServerFn(bindAnonToAccount);

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);

  // On any SIGNED_IN event (incl. the one fired after the user clicks the
  // email confirmation link), bind the anon token and navigate forward.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_IN" && session) {
        try {
          await bind({ data: { anonToken: getAnonToken() } });
        } catch {
          /* non-fatal */
        }
        navigate({ to: (next as "/") ?? "/profile" });
      }
    });
    // If we already have a session on mount (post-confirmation redirect),
    // fire the same flow.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        bind({ data: { anonToken: getAnonToken() } })
          .catch(() => {})
          .finally(() => navigate({ to: (next as "/") ?? "/profile" }));
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [bind, navigate, next]);

  function validate() {
    const e = z.string().email().safeParse(email.trim());
    if (!e.success) return "That doesn't look like an email.";
    if (password.length < 8) return "Password must be at least 8 characters.";
    return null;
  }

  async function submit() {
    if (busy) return;
    setErr(null);
    setInfo(null);
    const v = validate();
    if (v) {
      setErr(v);
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(next)}` : ""}`
            : undefined;
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;
        // If email confirmation is required, no session is returned.
        if (!data.session) {
          setEmailSent(true);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        // onAuthStateChange handles redirect.
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    setErr(null);
    setInfo(null);
    setBusy(true);
    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(next)}` : ""}`
          : undefined;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error) throw error;
      setInfo("Confirmation email resent.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not resend.");
    } finally {
      setBusy(false);
    }
  }

  if (emailSent) {
    return (
      <section className="px-6 pt-20 pb-12 max-w-md mx-auto">
        <header className="mb-10">
          <p className="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">
            Confirm your email
          </p>
          <h1 className="font-display text-3xl text-ink mb-3">Almost there.</h1>
          <p className="text-ink-muted text-sm">
            We sent a confirmation link to <span className="text-ink">{email}</span>. Tap it on this
            device to activate your account, then come back to sign in.
          </p>
        </header>
        <div className="bg-embers ring-1 ring-white/5 p-6 rounded-3xl space-y-4">
          <div className="flex items-center gap-3 text-ink">
            <CheckCircle2 className="size-5 text-flare" />
            <span className="text-sm">Waiting for confirmation…</span>
          </div>
          {info && (
            <p className="text-flare text-xs ring-1 ring-flare/20 bg-flare/10 rounded-lg px-3 py-2">
              {info}
            </p>
          )}
          {err && (
            <p className="text-pulse text-xs ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
              {err}
            </p>
          )}
          <button
            onClick={resendConfirmation}
            disabled={busy}
            className="w-full bg-flare text-night py-3 rounded-xl font-semibold disabled:opacity-60 font-display"
          >
            {busy ? "Resending…" : "Resend confirmation email"}
          </button>
          <button
            onClick={() => {
              setEmailSent(false);
              setMode("signin");
            }}
            className="w-full text-ink-muted text-xs uppercase tracking-widest py-2"
          >
            Back to sign in
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="px-6 pt-20 pb-12 max-w-md mx-auto">
      <header className="mb-8">
        <p className="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">
          {mode === "signin" ? "Welcome back" : "Create account"}
        </p>
        <h1 className="font-display text-3xl text-ink mb-3">
          {mode === "signin" ? "Sign in to Matchbox." : "Keep your sparks."}
        </h1>
        <p className="text-ink-muted text-sm">
          {mode === "signin"
            ? "Use your email and password."
            : "Email + password. We'll send one confirmation email to verify it's you."}
        </p>
      </header>

      <div className="flex gap-1 mb-6 bg-embers ring-1 ring-white/5 rounded-xl p-1">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setErr(null);
              setInfo(null);
            }}
            className={`flex-1 py-2 rounded-lg text-xs uppercase tracking-widest font-semibold transition-colors ${
              mode === m ? "bg-flare text-night" : "text-ink-muted"
            }`}
          >
            {m === "signin" ? "Sign in" : "Sign up"}
          </button>
        ))}
      </div>

      <div className="bg-embers ring-1 ring-white/5 p-6 rounded-3xl">
        <label className="block text-xs font-medium uppercase tracking-widest text-ink-muted mb-3">
          Email
        </label>
        <div className="relative mb-4">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-dim" />
          <input
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@somewhere.com"
            className="w-full bg-night/50 border-0 ring-1 ring-white/10 rounded-xl pl-10 pr-4 py-3 text-ink placeholder:text-ink-dim focus:ring-flare/60 focus:outline-none"
          />
        </div>

        <label className="block text-xs font-medium uppercase tracking-widest text-ink-muted mb-3">
          Password
        </label>
        <div className="relative mb-5">
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-dim" />
          <input
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            className="w-full bg-night/50 border-0 ring-1 ring-white/10 rounded-xl pl-10 pr-4 py-3 text-ink placeholder:text-ink-dim focus:ring-flare/60 focus:outline-none"
          />
        </div>

        {err && (
          <p className="text-pulse text-xs mb-4 ring-1 ring-pulse/20 bg-pulse/10 rounded-lg px-3 py-2">
            {err}
          </p>
        )}
        {info && (
          <p className="text-flare text-xs mb-4 ring-1 ring-flare/20 bg-flare/10 rounded-lg px-3 py-2">
            {info}
          </p>
        )}

        <button
          onClick={submit}
          disabled={busy}
          className="w-full bg-flare text-night py-3 rounded-xl font-semibold disabled:opacity-60 font-display"
        >
          {busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </div>

      <p className="text-center text-[11px] text-ink-dim mt-6 leading-relaxed">
        {mode === "signup"
          ? "Registering binds your anonymous chats to your account so they don't burn out."
          : "Forgot your password? Email reset is coming soon — for now create a new account."}
      </p>
    </section>
  );
}
