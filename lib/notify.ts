// Notification preferences: who may get which email, pause until next season, unsubscribe links and the
// email footer. Shared by the app and the coaching-run edge function (inlined by
// scripts/build-coaching-function.mjs), so keep it free of imports. Sign-in codes and invites ignore it.

export type EmailKind = "coaching" | "briefing";

export interface NotifyPrefs {
  briefing: boolean;
  coaching: boolean;
  push?: boolean;
  /** YYYY-MM-DD: nothing until this date. */
  paused_until: string | null;
  unsubscribed_at: string | null;
  token?: string;
}

/** May this person get this kind of email today? No row yet = the defaults (yes). */
export function emailAllowed(
  p: NotifyPrefs | null | undefined,
  kind: EmailKind,
  todayISO: string,
): boolean {
  if (!p) return true;
  if (p.unsubscribed_at) return false;
  if (p.paused_until && todayISO < p.paused_until) return false;
  return kind === "coaching" ? p.coaching : p.briefing;
}

/** "Pause until next season": August 1, the start of the next Aug–Jul season. */
export function nextSeasonStart(todayISO: string): string {
  const y = Number(todayISO.slice(0, 4));
  const m = Number(todayISO.slice(5, 7));
  return `${m >= 8 ? y + 1 : y}-08-01`;
}

export function unsubscribeUrl(
  site: string,
  token: string,
  scope: EmailKind | "all" = "all",
): string {
  return `${site}/unsubscribe?t=${encodeURIComponent(token)}${scope === "all" ? "" : `&s=${scope}`}`;
}

/** One-click unsubscribe (RFC 8058) for mail apps: List-Unsubscribe headers pointing at our POST endpoint. */
export function unsubscribeHeaders(
  site: string,
  token: string,
  scope: EmailKind | "all" = "all",
): Record<string, string> {
  return {
    "List-Unsubscribe": `<${site}/api/unsubscribe?t=${encodeURIComponent(token)}${scope === "all" ? "" : `&s=${scope}`}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

/** Plain-text footer lines: why they got it, how to stop, and our postal address when it's set. */
export function emailFooter(o: {
  kind: EmailKind;
  unsubscribe: string | null;
  manage: string;
  address: string | null;
}): string[] {
  const why =
    o.kind === "coaching"
      ? "You're getting this because you're testing CoveyTracker."
      : "You're getting this weekly briefing from CoveyTracker.";
  return [
    why,
    o.unsubscribe
      ? `Unsubscribe: ${o.unsubscribe}`
      : "Don't want these? Reply and we'll stop.",
    `Choose what you get: ${o.manage}`,
    ...(o.address ? [`CoveyTracker · ${o.address}`] : []),
  ];
}
