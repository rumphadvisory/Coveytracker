"use client";

import { useEffect, useState } from "react";
import { cacheClear } from "@/lib/cache";
import { loadOutbox } from "@/lib/outbox";
import { clearSupport, isReadOnlyError, timeLeft, untilLabel } from "@/lib/support";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";

/**
 * Shown across the top while a platform admin is inside someone else's account (Command center →
 * Open in app). View only refuses changes; support access saves them to the account.
 * This part explains refused saves; SupportStrip (in the Nav header) shows the mode and Exit.
 */
export default function SupportBanner() {
  const { support } = useProperty();
  const [toast, setToast] = useState<string | null>(null);

  // Saving in view-only mode throws ReadOnlyError: explain it instead of failing silently.
  useEffect(() => {
    if (support?.mode !== "view") return;
    const say = () => {
      setToast("View only: nothing was saved. Turn on support access in the Command center to make changes.");
      window.setTimeout(() => setToast(null), 6000);
    };
    const onError = (e: ErrorEvent) => {
      if (isReadOnlyError(e.error) || /^View only:/.test(e.message ?? "")) {
        e.preventDefault();
        say();
      }
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isReadOnlyError(e.reason)) {
        e.preventDefault();
        say();
      }
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [support?.mode]);

  if (!toast) return null;
  return (
    <div className="fixed inset-x-4 bottom-24 z-[1100] mx-auto max-w-md rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg print:hidden" role="alert">
      {toast}
    </div>
  );
}

/** The strip at the top of the header (rendered by Nav so it stays visible while scrolling). */
export function SupportStrip() {
  const { support, property } = useProperty();
  if (!support) return null;

  async function exit() {
    const waiting = loadOutbox(property.id).length;
    if (waiting && !window.confirm(`${waiting} change${waiting === 1 ? " is" : "s are"} still waiting to upload to ${property.name}. Leave anyway? They'll stay on this device and upload next time you open this account with support access.`)) return;
    clearSupport();
    // Don't keep the account's offline copies on this device.
    await cacheClear().catch(() => {});
    window.location.href = `/admin?tab=accounts&account=${property.id}`;
  }

  const view = support.mode === "view";
  return (
    <>
      <div className={`flex items-center gap-2 px-3 py-2 text-sm text-white print:hidden ${view ? "bg-ink" : "bg-covey"}`} role="status">
        <Icon name={view ? "visibility" : "support_agent"} className="text-[20px]" />
        <span className="min-w-0 flex-1">
          <strong>{view ? "Viewing" : "Support access"}</strong> · {property.name} ·{" "}
          {view ? (
            "view only, nothing can be changed"
          ) : (
            <>
              changes save to their account · until {support.expiresAt ? untilLabel(support.expiresAt) : "ended"}
              {support.expiresAt && <span className="hidden sm:inline"> ({timeLeft(support.expiresAt, Date.now())})</span>}
            </>
          )}
        </span>
        <button type="button" onClick={exit} className="shrink-0 rounded-full bg-white/20 px-3 py-1 font-semibold hover:bg-white/30">
          Exit
        </button>
      </div>
    </>
  );
}
