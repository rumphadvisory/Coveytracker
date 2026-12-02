"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Icon from "@/components/Icon";
import { createClient } from "@/lib/supabase/client";

const WHAT: Record<string, string> = {
  coaching: "setup tips and check-ins",
  briefing: "the weekly briefing",
  all: "all CoveyTracker emails",
};

/**
 * Unsubscribe from an email link, no sign-in needed. Asks for one tap (so link scanners in mail apps
 * can't unsubscribe anyone by opening the link); mail apps' own one-click button posts to /api/unsubscribe.
 */
function Unsubscribe() {
  const q = useSearchParams();
  const token = q.get("t") ?? "";
  const scope =
    q.get("s") === "coaching" || q.get("s") === "briefing"
      ? (q.get("s") as string)
      : "all";
  const [state, setState] = useState<"ask" | "busy" | "done" | "bad">(
    token ? "ask" : "bad",
  );
  const [did, setDid] = useState(scope);

  async function go(s: string) {
    setState("busy");
    const { data, error } = await createClient().rpc("unsubscribe_by_token", {
      p_token: token,
      p_scope: s,
    });
    if (error || !data?.ok) return setState("bad");
    setDid(s);
    setState("done");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <Image
          src="/logo-mark.png"
          alt="CoveyTracker"
          width={512}
          height={512}
          className="mx-auto h-20 w-20"
        />
      </div>
      <div className="card space-y-3 text-sm">
        {state === "done" ? (
          <>
            <h1 className="h-section flex items-center gap-2">
              <Icon name="check_circle" className="text-forest" /> You&apos;re
              unsubscribed
            </h1>
            <p className="text-bark">
              You won&apos;t get {WHAT[did]} anymore. Sign-in codes still arrive
              when you ask for one. You can turn emails back on any time in the
              app: Manage, then Notifications.
            </p>
          </>
        ) : state === "bad" ? (
          <>
            <h1 className="h-section">That link didn&apos;t work</h1>
            <p className="text-bark">
              It may be incomplete. Reply to any CoveyTracker email and
              we&apos;ll take you off the list, or change what you get in the
              app: Manage, then Notifications.
            </p>
          </>
        ) : (
          <>
            <h1 className="h-section">Unsubscribe from {WHAT[scope]}?</h1>
            <p className="text-bark">Sign-in codes aren&apos;t affected.</p>
            <button
              type="button"
              className="btn-primary w-full"
              disabled={state === "busy"}
              onClick={() => go(scope)}
            >
              {state === "busy" ? "Unsubscribing…" : "Unsubscribe"}
            </button>
            {scope !== "all" && (
              <button
                type="button"
                className="btn-ghost w-full"
                disabled={state === "busy"}
                onClick={() => go("all")}
              >
                Unsubscribe from all CoveyTracker emails
              </button>
            )}
          </>
        )}
        <p className="text-center text-xs text-bark">
          <Link
            href="/login?next=/manage%23notifications"
            className="font-semibold text-forest underline"
          >
            Choose what you get
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <Unsubscribe />
    </Suspense>
  );
}
