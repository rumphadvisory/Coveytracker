"use client";

// Records a personal note as a coaching touch, then opens the admin's mail app with it written.
// Linked from Command center buttons and from the admin alert emails (/admin/send?kind=&to=&alert=),
// so a note sent from either place shows on the person's history and counts toward coaching.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { NOTE_STEP, noteHref, type NoteKind } from "@/lib/alerts";
import { errorMessage } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";

const KINDS: NoteKind[] = ["signin", "welcome", "signup", "reply"];

function SendNote() {
  const params = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const kind = KINDS.find((k) => k === params.get("kind")) ?? null;
  const to = (params.get("to") ?? "").trim().toLowerCase();
  const alertId = params.get("alert");
  const valid = !!kind && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to);
  const href = valid ? noteHref(kind!, to) : null;
  const [state, setState] = useState<"working" | "done" | "error">("working");
  const [error, setError] = useState<string | null>(null);

  const ran = useRef(false);
  useEffect(() => {
    if (!valid || !href || ran.current) return;
    ran.current = true;
    (async () => {
      const { data: ok, error: e } = await sb.rpc("is_platform_admin");
      if (e || !ok) {
        setError(
          e
            ? errorMessage(e)
            : "Only CoveyTracker admins can send these notes.",
        );
        setState("error");
        return;
      }
      // One record per link, even if the page is reopened or refreshed.
      const key = `ct:note-logged:${kind}:${to}:${alertId ?? ""}`;
      let logged = false;
      try {
        logged = sessionStorage.getItem(key) === "1";
      } catch {}
      if (!logged) {
        const { error: insertError } = await sb
          .from("admin_access_log")
          .insert({
            action: "coaching sent",
            detail: { step: NOTE_STEP[kind!], email: to, via: "note" },
          });
        if (insertError) {
          setError(errorMessage(insertError));
          setState("error");
          return;
        }
        try {
          sessionStorage.setItem(key, "1");
        } catch {}
      }
      if (alertId)
        await sb
          .from("admin_alerts")
          .update({ seen_at: new Date().toISOString() })
          .eq("id", alertId)
          .is("seen_at", null)
          .then(
            () => {},
            () => {},
          );
      setState("done");
      window.location.href = href;
    })();
  }, [sb, valid, href, kind, to, alertId]);

  return (
    <div className="min-h-screen bg-sand px-4 py-10">
      <div className="card mx-auto max-w-md space-y-3 text-center">
        <Icon name="mail" className="text-5xl text-forest" />
        {!valid ? (
          <p className="text-sm text-bark">
            This note link is missing its address.
          </p>
        ) : state === "working" ? (
          <p className="text-sm text-bark">Recording the note for {to}…</p>
        ) : state === "error" ? (
          <p className="text-sm text-red-700">{error}</p>
        ) : (
          <>
            <h1 className="h-section">Recorded for {to}</h1>
            <p className="text-sm text-bark">
              Your email app should open with the note written. If it
              didn&apos;t, tap below.
            </p>
            <a href={href!} className="btn-primary inline-flex">
              <Icon name="send" /> Open the note
            </a>
          </>
        )}
        <div>
          <Link
            href="/admin?tab=users"
            className="text-sm font-semibold text-forest"
          >
            Back to the Command center
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function SendNotePage() {
  return (
    <Suspense fallback={null}>
      <SendNote />
    </Suspense>
  );
}
