// Where the app opens. iPhones remember the start page from when the icon was added (older icons open Field
// Mode), and the phone closes a backgrounded app quickly, so a fresh launch picks the page instead:
// a hunt in progress → Field Mode; otherwise the page you were last on (if recent) → else Home.

export type LastPage = { path: string; at: number };

/** Pages the app is launched onto (the icon's start page, old or new). */
const ENTRY = new Set(["/home", "/field"]);
/** Pages not worth reopening onto. */
const SKIP = new Set(["/onboarding"]);
export const RESUME_WITHIN_MS = 12 * 3600_000;

export function shouldRemember(path: string): boolean {
  return !SKIP.has(path.split("?")[0]);
}

/**
 * Where to go on a fresh launch, or null to stay. `path` is where the app opened; `huntActive` = a Field Mode hunt
 * is running on this phone.
 */
export function launchTarget(path: string, last: LastPage | null, now: number, huntActive: boolean): string | null {
  const bare = path.split("?")[0];
  if (!ENTRY.has(bare)) return null; // opened a specific link: respect it
  if (huntActive) return bare === "/field" ? null : "/field";
  if (last && now - last.at < RESUME_WITHIN_MS && last.path !== path && shouldRemember(last.path)) return last.path;
  return bare === "/field" ? "/home" : null;
}

export function parseLastPage(raw: string | null): LastPage | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.path === "string" && v.path.startsWith("/") && !v.path.startsWith("//") && typeof v.at === "number" ? v : null;
  } catch {
    return null;
  }
}
