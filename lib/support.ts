// Support access: a platform admin opens a tester's account inside the app.
//   view    = read only (admins can read every property; the database blocks their writes anyway)
//   support = can make changes as a temporary manager while a support session is active
// Kept in sessionStorage under ct:support (cleared at sign-out like every ct:* key, and when the tab closes).

export type SupportMode = "view" | "support";

export interface SupportView {
  propertyId: string;
  propertyName: string;
  mode: SupportMode;
  /** support mode only */
  sessionId?: string;
  expiresAt?: string;
}

export type { SupportSessionRow } from "../types/database.ts";
import type { SupportSessionRow } from "../types/database.ts";

export const SUPPORT_KEY = "ct:support";

export function parseSupport(raw: string | null | undefined): SupportView | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<SupportView>;
    if (typeof v.propertyId !== "string" || !v.propertyId) return null;
    if (v.mode !== "view" && v.mode !== "support") return null;
    return {
      propertyId: v.propertyId,
      propertyName: typeof v.propertyName === "string" ? v.propertyName : "this account",
      mode: v.mode,
      ...(v.mode === "support" && typeof v.sessionId === "string" ? { sessionId: v.sessionId } : {}),
      ...(v.mode === "support" && typeof v.expiresAt === "string" ? { expiresAt: v.expiresAt } : {}),
    };
  } catch {
    return null;
  }
}

export function readSupport(): SupportView | null {
  try {
    return parseSupport(sessionStorage.getItem(SUPPORT_KEY));
  } catch {
    return null;
  }
}

export function writeSupport(v: SupportView) {
  try {
    sessionStorage.setItem(SUPPORT_KEY, JSON.stringify(v));
  } catch {}
}

export function clearSupport() {
  try {
    sessionStorage.removeItem(SUPPORT_KEY);
  } catch {}
}

/** True while an admin is looking at someone else's account read-only: writes are refused. */
export function isViewOnly(): boolean {
  return readSupport()?.mode === "view";
}

export class ReadOnlyError extends Error {
  constructor() {
    super("View only: changes are off while you're viewing this account as support.");
    this.name = "ReadOnlyError";
  }
}

export const isReadOnlyError = (e: unknown) => e instanceof ReadOnlyError || (e instanceof Error && e.name === "ReadOnlyError");

/** A session is active until it is ended or expires. */
export function isActive(s: Pick<SupportSessionRow, "ended_at" | "expires_at">, now: number): boolean {
  return !s.ended_at && new Date(s.expires_at).getTime() > now;
}

/** The newest active session in a list (for a property, or for one admin on a property). */
export function activeSession<T extends Pick<SupportSessionRow, "ended_at" | "expires_at" | "started_at">>(rows: T[], now: number): T | null {
  return rows.filter((r) => isActive(r, now)).sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;
}

/** "Mon, Dec 7 at 3:15 PM" */
export function untilLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} at ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** "6 days left", "5 hours left", "ends soon" */
export function timeLeft(iso: string, now: number): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "ended";
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)} days left`;
  if (h >= 1) return `${h} hour${h === 1 ? "" : "s"} left`;
  return "ends soon";
}

/** Email to the owner when support access is turned on (used when the edge function isn't deployed). */
export function supportNoticeEmail(o: { ownerName: string; propertyName: string; expiresAt: string; reason?: string | null }) {
  const first = o.ownerName.trim().split(/\s+/)[0] || "there";
  return {
    subject: `CoveyTracker support access for ${o.propertyName}`,
    body: [
      `Hi ${first},`,
      "",
      `We've turned on support access for ${o.propertyName} so we can help${o.reason ? ` with: ${o.reason}` : "."}`,
      `Until ${untilLabel(o.expiresAt)}, CoveyTracker support can view and update your property's records, like a manager. We can't delete your property or change its owner.`,
      "",
      "You can end it any time: open CoveyTracker, go to Manage, then Team, and tap End access.",
      "",
      "Questions? Just reply to this email.",
      "",
      "The CoveyTracker team",
    ].join("\n"),
  };
}
