// Shooting preserves: a bird ledger the state rules ask for. Birds come in (lots: bought or raised,
// with the supplier details most states want on file), go out (releases), and come back as harvest
// on the hunter register (name, address, license, birds taken). Pure functions, no React.
//
// State report forms are not built yet (waiting on VA / SC / NC copies); the exports here are the
// records those reports are filled from: purchase log, release log, hunter register.

export const PRESERVE_SPECIES = [
  { id: "quail", label: "Bobwhite quail", short: "Quail" },
  { id: "pheasant", label: "Pheasant", short: "Pheasant" },
  { id: "chukar", label: "Chukar", short: "Chukar" },
  { id: "partridge", label: "Hungarian partridge", short: "Huns" },
  { id: "mallard", label: "Mallard", short: "Mallard" },
] as const;

export type PreserveSpecies = (typeof PRESERVE_SPECIES)[number]["id"];

export const speciesLabel = (id: string, short = false) => {
  const s = PRESERVE_SPECIES.find((x) => x.id === id);
  return s ? (short ? s.short : s.label) : id.charAt(0).toUpperCase() + id.slice(1);
};

/** properties.preserve: the preserve license. Every field optional; a manager fills it in. */
export type PreserveInfo = {
  state?: string | null;
  license_no?: string | null;
  /** Licensed acres (some states set a minimum or count acres toward release limits). */
  acres?: number | null;
  /** Commercial (open to the public) or private (members and guests only). */
  type?: "commercial" | "private" | null;
  expires_on?: string | null;
  notes?: string | null;
};

export type LicenseKind = "state" | "preserve" | "operator" | "exempt";

export const LICENSE_KINDS: Record<LicenseKind, string> = {
  state: "Own hunting license",
  preserve: "Preserve hunting license",
  operator: "Covered by the preserve's license",
  exempt: "Exempt (youth, senior, other)",
};

export type Lot = {
  id: string;
  received_on: string;
  species: string;
  count: number;
  source?: "bought" | "raised" | string;
  supplier?: string | null;
  supplier_address?: string | null;
  supplier_phone?: string | null;
  supplier_license?: string | null;
  npip_no?: string | null;
  invoice_no?: string | null;
  cost?: number | null;
  losses?: number | null;
  notes?: string | null;
};

export type Release = {
  id: string;
  lot_id?: string | null;
  released_on: string;
  species: string;
  count: number;
  course_id?: string | null;
  band_from?: string | null;
  band_to?: string | null;
  lat?: number | null;
  lng?: number | null;
  notes?: string | null;
};

export type RegisterEntry = {
  id: string;
  date: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  license_no?: string | null;
  license_kind?: LicenseKind | string | null;
  taken?: Record<string, number> | null;
  guide?: string | null;
  notes?: string | null;
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Birds taken on one register line, all species. */
export const takenTotal = (e: Pick<RegisterEntry, "taken">) =>
  Object.values(e.taken ?? {}).reduce((t, v) => t + n(v), 0);

// ---------- License year ----------

/** Month (1-12) a preserve license year starts in. Most states run July–June. */
const LICENSE_START: Record<string, number> = { GA: 4, TX: 9 };

export function licenseStartMonth(state: string | null | undefined): number {
  return LICENSE_START[(state ?? "").toUpperCase()] ?? 7;
}

const pad = (x: number) => String(x).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 1-12

/** The license year a date falls in: { start, end, label } (dates YYYY-MM-DD). */
export function licenseYear(state: string | null | undefined, date: string) {
  const m0 = licenseStartMonth(state);
  const [y, m] = date.split("-").map(Number);
  const startY = m >= m0 ? y : y - 1;
  const endM = m0 === 1 ? 12 : m0 - 1;
  const endY = m0 === 1 ? startY : startY + 1;
  const start = `${startY}-${pad(m0)}-01`;
  const end = `${endY}-${pad(endM)}-${pad(lastDay(endY, endM))}`;
  return { start, end, label: startY === endY ? String(startY) : `${startY}-${endY}` };
}

/**
 * When the state's annual report is due for a license year ending `end`, from what the agencies
 * publish (verify each season; forms come later). Null when we don't know of a fixed date.
 */
export function reportDue(state: string | null | undefined, end: string): { due: string; what: string } | null {
  const s = (state ?? "").toUpperCase();
  const endY = Number(end.slice(0, 4));
  const addDays = (iso: string, days: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  switch (s) {
    case "NC":
      return { due: addDays(end, 15), what: "Game Birds Report, 15 days after the license expires" };
    case "SC":
      return { due: `${endY}-06-01`, what: "Annual preserve report, by June 1" };
    case "AR":
      return { due: `${endY}-05-01`, what: "Daily Release and Harvest Report, by May 1" };
    case "OK":
      return { due: `${endY}-07-31`, what: "Annual report of birds held, obtained, released and killed, by July 31" };
    default:
      return null;
  }
}

/** States where released birds must carry leg bands. */
export const BAND_STATES = ["NC", "LA", "TX"];
export const bandsRequired = (state: string | null | undefined) => BAND_STATES.includes((state ?? "").toUpperCase());

// ---------- Ledger ----------

export type SpeciesLedger = {
  species: string;
  /** Birds received (bought or raised) in the window. */
  received: number;
  /** Died or lost before release. */
  losses: number;
  released: number;
  taken: number;
  /** Received less losses less released: birds still in the pens (never below 0). */
  onHand: number;
  /** Share of released birds taken by hunters (null with no releases). */
  recovery: number | null;
};

const inWindow = (d: string, from?: string | null, to?: string | null) => (!from || d >= from) && (!to || d <= to);

/**
 * Received / lost / released / taken by species for a date window (inclusive; open ends allowed).
 * Pens on hand use everything up to `to`, since birds bought last year can be released this year.
 */
export function ledger(
  lots: Lot[],
  releases: Release[],
  register: RegisterEntry[],
  from?: string | null,
  to?: string | null,
): SpeciesLedger[] {
  const by = new Map<string, SpeciesLedger>();
  const row = (sp: string) => {
    let r = by.get(sp);
    if (!r) by.set(sp, (r = { species: sp, received: 0, losses: 0, released: 0, taken: 0, onHand: 0, recovery: null }));
    return r;
  };
  const pens = new Map<string, number>();
  const pen = (sp: string, d: number) => pens.set(sp, (pens.get(sp) ?? 0) + d);
  for (const l of lots) {
    if (to && l.received_on > to) continue;
    pen(l.species, n(l.count) - n(l.losses));
    if (inWindow(l.received_on, from, to)) {
      const r = row(l.species);
      r.received += n(l.count);
      r.losses += n(l.losses);
    }
  }
  for (const x of releases) {
    if (to && x.released_on > to) continue;
    pen(x.species, -n(x.count));
    if (inWindow(x.released_on, from, to)) row(x.species).released += n(x.count);
  }
  for (const e of register) {
    if (!inWindow(e.date, from, to)) continue;
    for (const [sp, c] of Object.entries(e.taken ?? {})) if (n(c) > 0) row(sp).taken += n(c);
  }
  for (const [sp, c] of pens) if (c !== 0 || by.has(sp)) row(sp).onHand = Math.max(0, c);
  for (const r of by.values()) r.recovery = r.released > 0 ? r.taken / r.released : null;
  const order = PRESERVE_SPECIES.map((s) => s.id as string);
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  return [...by.values()].sort((a, b) => rank(a.species) - rank(b.species) || a.species.localeCompare(b.species));
}

/** Birds released from a lot so far, and how many are left in it. */
export function lotRemaining(lot: Lot, releases: Release[]): number {
  const out = releases.filter((r) => r.lot_id === lot.id).reduce((t, r) => t + n(r.count), 0);
  return Math.max(0, n(lot.count) - n(lot.losses) - out);
}

/** Month-by-month released and taken (all species), oldest first: [{ month: "2026-11", released, taken, hunters }]. */
export function monthly(releases: Release[], register: RegisterEntry[], from?: string | null, to?: string | null) {
  const by = new Map<string, { month: string; released: number; taken: number; hunters: number }>();
  const row = (d: string) => {
    const m = d.slice(0, 7);
    let r = by.get(m);
    if (!r) by.set(m, (r = { month: m, released: 0, taken: 0, hunters: 0 }));
    return r;
  };
  for (const x of releases) if (inWindow(x.released_on, from, to)) row(x.released_on).released += n(x.count);
  for (const e of register) {
    if (!inWindow(e.date, from, to)) continue;
    const r = row(e.date);
    r.taken += takenTotal(e);
    r.hunters += 1;
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** The lot a new release most likely comes from: oldest lot of that species with birds left. */
export function suggestLot(lots: Lot[], releases: Release[], species: string): Lot | null {
  return (
    [...lots]
      .filter((l) => l.species === species && lotRemaining(l, releases) > 0)
      .sort((a, b) => a.received_on.localeCompare(b.received_on))[0] ?? null
  );
}

/** Band numbers in a release, when both ends are numbers ("1001"–"1024" → 24). */
export function bandCount(from?: string | null, to?: string | null): number | null {
  const a = Number((from ?? "").replace(/\D/g, ""));
  const b = Number((to ?? "").replace(/\D/g, ""));
  if (!from || !to || !Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return b - a + 1;
}

/** "6 quail, 2 pheasant" */
export function takenText(taken: Record<string, number> | null | undefined): string {
  const parts = Object.entries(taken ?? {})
    .filter(([, c]) => n(c) > 0)
    .map(([sp, c]) => `${c} ${speciesLabel(sp, true).toLowerCase()}`);
  return parts.length ? parts.join(", ") : "No birds";
}

// ---------- Receipts and exports ----------

/** A plain-text harvest receipt to text or email the hunter (many states want one to travel with the birds). */
export function receiptText(e: RegisterEntry, place: { name: string; preserve?: PreserveInfo | null }): string {
  const p = place.preserve ?? {};
  const lines = [
    `${place.name}: shooting preserve harvest receipt`,
    p.license_no ? `Preserve license: ${p.state ? `${p.state} ` : ""}${p.license_no}` : null,
    `Date: ${e.date}`,
    `Hunter: ${e.name}`,
    e.license_no ? `Hunting license: ${e.license_no}` : e.license_kind ? LICENSE_KINDS[e.license_kind as LicenseKind] ?? null : null,
    `Birds taken: ${takenText(e.taken)}`,
    "Pen-raised birds taken on a licensed shooting preserve.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** CSV cell: quote when needed; neutralise leading = + - @ so spreadsheets don't run it as a formula. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const csv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

export function lotsCsv(lots: Lot[]): string {
  return csv([
    ["Date received", "Species", "Birds", "Losses", "Source", "Supplier", "Supplier address", "Supplier phone", "Supplier license", "NPIP no.", "Invoice no.", "Cost", "Notes"],
    ...[...lots]
      .sort((a, b) => a.received_on.localeCompare(b.received_on))
      .map((l) => [l.received_on, speciesLabel(l.species), l.count, n(l.losses), l.source ?? "bought", l.supplier, l.supplier_address, l.supplier_phone, l.supplier_license, l.npip_no, l.invoice_no, l.cost, l.notes]),
  ]);
}

export function releasesCsv(releases: Release[], courseName: (id: string) => string = () => ""): string {
  return csv([
    ["Date", "Species", "Birds", "Course", "Band from", "Band to", "Latitude", "Longitude", "Notes"],
    ...[...releases]
      .sort((a, b) => a.released_on.localeCompare(b.released_on))
      .map((r) => [r.released_on, speciesLabel(r.species), r.count, r.course_id ? courseName(r.course_id) : "", r.band_from, r.band_to, r.lat?.toFixed(5), r.lng?.toFixed(5), r.notes]),
  ]);
}

export function registerCsv(register: RegisterEntry[]): string {
  const species = PRESERVE_SPECIES.map((s) => s.id as string);
  const extra = [...new Set(register.flatMap((e) => Object.keys(e.taken ?? {})))].filter((s) => !species.includes(s));
  const cols = [...species.filter((s) => register.some((e) => n(e.taken?.[s]) > 0)), ...extra];
  return csv([
    ["Date", "Hunter", "Address", "Phone", "License no.", "License", ...cols.map((c) => speciesLabel(c)), "Total", "Guide", "Notes"],
    ...[...register]
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
      .map((e) => [
        e.date,
        e.name,
        e.address,
        e.phone,
        e.license_no,
        e.license_kind ? LICENSE_KINDS[e.license_kind as LicenseKind] ?? e.license_kind : "",
        ...cols.map((c) => n(e.taken?.[c])),
        takenTotal(e),
        e.guide,
        e.notes,
      ]),
  ]);
}
