"use client";

import { reportEvent } from "./telemetry-client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Supabase's auth errors are terse; say what happened and what to do. */
export function friendlyAuthError(message: string, step: "send" | "verify"): string {
  const m = message.toLowerCase();
  if (m.includes("rate limit") || m.includes("too many"))
    return "Too many sign-in emails have been sent in the last hour. Use the most recent email you received, or wait a bit and try again.";
  if (m.includes("only request this after"))
    return "A sign-in email was just sent. Wait a few seconds before asking for another one.";
  if (m.includes("not invited"))
    return "That email hasn't been invited yet. CoveyTracker is invite-only during the beta: ask whoever manages your place to invite this exact email, or join the free beta on the home page.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled"))
    return "New accounts are turned off for this app. Ask the person who runs it to turn on sign-ups.";
  if (step === "verify" && (m.includes("expired") || m.includes("invalid") || m.includes("token")))
    return "That code didn't work. It may have expired, or a newer email replaced it. Check the most recent email, or send a new one.";
  return message;
}

export default function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? "That sign-in link expired or was already used." : null);

  // Opened from the home screen (installed app)? Email links always open the browser, never the app,
  // and tapping the link uses up the code, so in the app the code is the only way in.
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    const nav = window.navigator as Navigator & { standalone?: boolean };
    setInApp(window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true);
  }, []);

  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
    });
    setBusy(false);
    if (error) {
      setError(friendlyAuthError(error.message, "send"));
      reportEvent("auth_failed", `send: ${error.message}`);
    }
    else {
      setSent(true);
      setCode("");
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) {
      setError(friendlyAuthError(error.message, "verify"));
      reportEvent("auth_failed", `verify: ${error.message}`);
    }
    else router.replace(safeNext);
  }

  if (sent) {
    return (
      <form onSubmit={verifyCode} className="space-y-3">
        <div className="flex items-start gap-2">
          <span className="material-symbols-outlined text-forest">mark_email_read</span>
          <div>
            <h2 className="h-section">Check your email</h2>
            <p className="text-sm text-bark">
              We sent an 8-digit code to <strong>{email}</strong>. Open your email, then type the code here.
            </p>
            <p className="mt-1 text-xs text-bark">
              Not in your inbox? Check <strong>Promotions</strong> or <strong>Spam</strong>, and use only the newest email.
            </p>
          </div>
        </div>
        {inApp ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <strong>Use the code, not the button.</strong> The button in the email opens Safari instead of this app,
            and tapping it uses up the code.
          </p>
        ) : (
          <p className="rounded-xl bg-sand p-3 text-xs text-bark">
            Or tap <strong>Sign in</strong> in the email on this device. Use one or the other: each email works once.
          </p>
        )}
        <div>
          <label className="label" htmlFor="code">
            8-digit code
          </label>
          <input
            id="code"
            className="input text-center text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="12345678"
          />
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || code.length < 6}>
          {busy ? "Checking…" : "Sign in"}
        </button>
        <button type="button" className="btn-ghost w-full" onClick={() => (setSent(false), setError(null))}>
          Use a different email
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={sendLink} className="space-y-3">
      <h2 className="h-section">Sign in</h2>
      <p className="text-sm text-bark">No password needed. We&apos;ll email you an 8-digit code{inApp ? "" : " and a sign-in button"}.</p>
      <div>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@plantation.com"
        />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>
        <span className="material-symbols-outlined text-[20px]">send</span>
        {busy ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
