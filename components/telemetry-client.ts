"use client";

import { createClient } from "@/lib/supabase/client";
import { deviceSummary, newThrottle, shouldSend } from "@/lib/telemetry";
import { readSupport } from "@/lib/support";
import type { ClientEventKind } from "@/types/database";

const throttle = newThrottle();

function currentPropertyId(): string | null {
  try {
    return sessionStorage.getItem("ct:session-property") ?? localStorage.getItem("ct:propertyId");
  } catch {
    return null;
  }
}

export function device(): string {
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return deviceSummary(navigator.userAgent, window.innerWidth, standalone);
}

/** Report a trouble signal. Never throws; skipped offline or when throttled. */
export function reportEvent(kind: ClientEventKind, message: string, detail?: Record<string, unknown>) {
  try {
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (readSupport()) return; // an admin helping an account: not the account's own trouble
    if (!shouldSend(throttle, kind, message)) return;
    const sb = createClient();
    void sb
      .from("client_events")
      .insert({
        kind,
        message: message.slice(0, 2000),
        page: location.pathname.slice(0, 500),
        device: device().slice(0, 500),
        property_id: currentPropertyId(),
        detail: detail ?? null,
      })
      .then(() => {}, () => {});
  } catch {
    // Reporting must never break the app.
  }
}
