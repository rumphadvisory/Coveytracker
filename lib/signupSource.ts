/**
 * Where a beta signup came from. The /beta page tags signups "beta", or "beta:<from>" when the link carries
 * ?from= (e.g. /beta?from=instagram → "beta:instagram"); the home page form tags "home". Shown in the Command center.
 */

export type SourceCount = {
  source: string;
  label: string;
  total: number;
  last7d: number;
  invited: number;
};

/** The ?from= value from a link, cleaned to a short lowercase slug (or null). */
export function cleanFrom(
  from: string | string[] | null | undefined,
): string | null {
  const v = Array.isArray(from) ? from[0] : from;
  if (!v) return null;
  const slug = v
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || null;
}

/** The value stored on the waitlist row. */
export function signupSource(
  page: "beta" | "home",
  from?: string | null,
): string {
  return from ? `${page}:${from}` : page;
}

const NAMES: Record<string, string> = {
  instagram: "Instagram",
  ig: "Instagram",
  facebook: "Facebook",
  fb: "Facebook",
  email: "Email",
  text: "Text message",
  sms: "Text message",
  qr: "QR code",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  x: "X",
  twitter: "X",
  tiktok: "TikTok",
};

/** Readable label: "beta:instagram" → "/beta · Instagram", "home" → "Home page", null → "Before tracking". */
export function sourceLabel(source: string | null | undefined): string {
  if (!source) return "Before tracking";
  const [page, from] = source.split(":", 2);
  const where =
    page === "beta"
      ? "/beta"
      : page === "home"
        ? "Home page"
        : page === "admin"
          ? "Invited directly"
          : page;
  if (!from) return where === "/beta" ? "/beta link" : where;
  const name =
    NAMES[from] ??
    from.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return `${where} · ${name}`;
}

/** Signups grouped by source, most first. */
export function sourceCounts(
  rows: {
    source?: string | null;
    created_at: string;
    invited_at?: string | null;
  }[],
  now: Date,
): SourceCount[] {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const by = new Map<string, SourceCount>();
  for (const r of rows) {
    const key = r.source ?? "";
    const c = by.get(key) ?? {
      source: key,
      label: sourceLabel(r.source),
      total: 0,
      last7d: 0,
      invited: 0,
    };
    c.total++;
    if (r.created_at >= weekAgo) c.last7d++;
    if (r.invited_at) c.invited++;
    by.set(key, c);
  }
  return [...by.values()].sort(
    (a, b) =>
      b.total - a.total ||
      b.last7d - a.last7d ||
      a.label.localeCompare(b.label),
  );
}

/** True for signups that came through the /beta page. */
export const fromBetaPage = (source: string | null | undefined) =>
  !!source && (source === "beta" || source.startsWith("beta:"));
