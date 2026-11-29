// Trouble signals from the app (errors, stuck uploads, failed sign-ins, setup drop-offs) for the
// command center. Fire-and-forget: never blocks or breaks the screen, and throttled so a loop
// can't flood the table.
import type { ClientEventKind } from "../types/database";

export interface Throttle {
  sent: number;
  seen: Set<string>;
}

export const MAX_PER_SESSION = 25;

export function newThrottle(): Throttle {
  return { sent: 0, seen: new Set() };
}

/** Send each distinct event once per session, up to a cap. */
export function shouldSend(t: Throttle, kind: ClientEventKind, message: string): boolean {
  if (t.sent >= MAX_PER_SESSION) return false;
  const key = `${kind}|${message.slice(0, 200)}`;
  if (t.seen.has(key)) return false;
  t.seen.add(key);
  t.sent++;
  return true;
}

/** Short device description for support (no identifiers). */
export function deviceSummary(ua: string, width?: number, standalone?: boolean): string {
  const os = /iPhone|iPad|iPod/.test(ua)
    ? `iOS ${(ua.match(/OS (\d+)[_.](\d+)/) ?? []).slice(1, 3).join(".") || ""}`.trim()
    : /Android (\d+)/.test(ua)
      ? `Android ${ua.match(/Android (\d+)/)![1]}`
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : "Other";
  const browser = /CriOS|Chrome\//.test(ua) && !/Edg\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Edg\//.test(ua) ? "Edge" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const inApp = /FBAN|FBAV|Instagram/.test(ua) ? " in Facebook/Instagram" : "";
  return `${os} · ${browser}${inApp}${standalone ? " · home-screen app" : ""}${width ? ` · ${width}px` : ""}`;
}
