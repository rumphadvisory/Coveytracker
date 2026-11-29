"use client";

import { useEffect } from "react";
import { reportEvent } from "./telemetry-client";

/** Catches uncaught errors anywhere in the app and reports them (once each). */
export default function Telemetry() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      if (!e.message || /ResizeObserver loop/.test(e.message)) return;
      reportEvent("error", e.message, { source: e.filename ? `${e.filename}:${e.lineno}` : undefined });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason ?? "");
      if (!msg || /fetch|network|load failed/i.test(msg)) return; // no signal isn't a bug
      reportEvent("error", msg, { unhandledRejection: true });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
