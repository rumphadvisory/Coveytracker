// Hunt areas set up by the club itself (self-serve walkthrough): dove fields now, ponds and deer areas next.
// Pure helpers: the field table a club pastes from its spreadsheet, crops and when a field is ready, the usual
// prep steps from the planting date, scouting per field, and how far setup has got.
import type { BoundaryShape, CourseRow, HabitatKind, HabitatWorkRow, GpsMarkRow, HuntAreaRow } from "../types/database.ts";
import { boundsCenter, shapesBounds, totalAcres } from "./geo.ts";

export const DAY = 86_400_000;

export type CropId = "sunflower" | "millet" | "wheat" | "corn" | "sorghum" | "other";

/** Days from planting to seed for doves (dry down included). Wheat is usually top-sown or a strip; no clock. */
export const CROPS: Record<CropId, { label: string; days: [number, number] | null; color: string }> = {
  sunflower: { label: "Sunflower", days: [90, 110], color: "#e0a800" },
  millet: { label: "Millet", days: [60, 90], color: "#b5793a" },
  wheat: { label: "Wheat", days: null, color: "#c9b458" },
  corn: { label: "Corn", days: [100, 120], color: "#d4c04a" },
  sorghum: { label: "Sorghum", days: [90, 110], color: "#a0522d" },
  other: { label: "Other", days: null, color: "#7a8b6f" },
};
export const CROP_ORDER = Object.keys(CROPS) as CropId[];

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const addDays = (d: string, n: number) => iso(at(d) + n * DAY);

/** Crop words in free text ("Sunflower and millet", "milo", "Browntop") → crop ids. */
export function parseCrops(text: string): CropId[] {
  const t = text.toLowerCase();
  const out: CropId[] = [];
  const add = (c: CropId) => out.includes(c) || out.push(c);
  if (/sunflower|sun ?flower/.test(t)) add("sunflower");
  if (/millet|browntop|proso|japanese/.test(t)) add("millet");
  if (/wheat/.test(t)) add("wheat");
  if (/corn|maize/.test(t)) add("corn");
  if (/sorghum|milo/.test(t)) add("sorghum");
  if (!out.length && t.trim()) add("other");
  return out;
}

/** When the field's seed should be ready: the slowest crop with a clock decides. */
export function readyWindow(crops: readonly string[], plantedOn: string | null | undefined): { from: string; to: string } | null {
  if (!plantedOn) return null;
  const clocks = crops.map((c) => CROPS[c as CropId]?.days).filter((d): d is [number, number] => !!d);
  if (!clocks.length) return null;
  const min = Math.max(...clocks.map((d) => d[0]));
  const max = Math.max(...clocks.map((d) => d[1]));
  return { from: addDays(plantedOn, min), to: addDays(plantedOn, max) };
}

/**
 * Working back from opening day: plant between `from` (seed ready by the opener even for slow years) and `to` (the latest
 * that can still make it). Slowest crop decides. Opener defaults to Sep 1, the usual dove opener; check your state's dates.
 */
export function plantingWindow(crops: readonly string[], opener: string): { from: string; to: string } | null {
  const clocks = crops.map((c) => CROPS[c as CropId]?.days).filter((d): d is [number, number] => !!d);
  if (!clocks.length) return null;
  return { from: addDays(opener, -Math.max(...clocks.map((d) => d[1]))), to: addDays(opener, -Math.max(...clocks.map((d) => d[0]))) };
}

/** The next Sep 1 on or after a date (the planting date if set, else today). */
export const nextOpener = (d: string) => (d.slice(5) <= "09-01" ? `${d.slice(0, 4)}-09-01` : `${Number(d.slice(0, 4)) + 1}-09-01`);

/** "Ready Aug 20–Sep 9", "Ready now", "Ready in 12 days". */
export function readyText(win: { from: string; to: string } | null, today: string): string {
  if (!win) return "";
  if (today >= win.from) return today > win.to ? "Seed ready" : "Ready now";
  const days = Math.round((at(win.from) - at(today)) / DAY);
  return days <= 45 ? `Ready in ${days} day${days === 1 ? "" : "s"}` : `Ready ${short(win.from)}–${short(win.to)}`;
}
export const short = (d: string) => new Date(at(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// ── The field table pasted from a spreadsheet ────────────────────────────────

export type ParsedField = {
  name: string;
  acres: number | null;
  crops: CropId[];
  stands: number | null;
  electricFence: boolean | null;
  burn: boolean | null;
};

type Col = keyof ParsedField;
const HEADERS: [Col, RegExp][] = [
  ["acres", /acre|\bac\b|size/],
  ["crops", /crop|plant|seed/],
  ["stands", /hunter|gun|stand|blind|spot|shooter/],
  ["electricFence", /fence/],
  ["burn", /burn/],
  ["name", /field|name|#/],
];

function yesNo(v: string): boolean | null {
  const t = v.trim().toLowerCase();
  if (/^(y|yes|true|x|1)$/.test(t)) return true;
  if (/^(n|no|false|0)$/.test(t)) return false;
  return null;
}

function num(v: string): number | null {
  const m = v.replace(/,/g, "").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Rows pasted from Excel/Sheets (tabs), a CSV, or typed with commas. A header row is recognised by its words
 *  (Field, Acres, Crop/Planted, Hunters/Guns/Stands, Fence, Burn); without one the order is name, acres, crop, stands. */
export function parseFieldTable(text: string): { fields: ParsedField[]; columns: Col[]; skipped: number } {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
  if (!lines.length) return { fields: [], columns: [], skipped: 0 };
  const sep = lines.some((l) => l.includes("\t")) ? "\t" : lines.some((l) => l.includes(",")) ? "," : /\s{2,}/;
  const rows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
  let columns: (Col | null)[] = [];
  const head = rows[0].map((c) => c.toLowerCase());
  const looksLikeHeader = head.some((h) => /acre|crop|plant|hunter|gun|stand|fence|burn/.test(h)) && !head.some((h) => /^\d+(\.\d+)?$/.test(h));
  if (looksLikeHeader) {
    const used = new Set<Col>();
    columns = head.map((h) => {
      const hit = HEADERS.find(([col, re]) => !used.has(col) && re.test(h));
      if (hit) used.add(hit[0]);
      return hit ? hit[0] : null;
    });
    if (!columns.includes("name")) columns[columns.findIndex((c) => c === null) >= 0 ? columns.findIndex((c) => c === null) : 0] = "name";
    rows.shift();
  } else {
    columns = ["name", "acres", "crops", "stands", "electricFence", "burn"];
  }
  const fields: ParsedField[] = [];
  let skipped = 0;
  for (const r of rows) {
    const f: ParsedField = { name: "", acres: null, crops: [], stands: null, electricFence: null, burn: null };
    r.forEach((cell, i) => {
      const col = columns[i];
      if (!col || !cell) return;
      if (col === "name") f.name = cell.slice(0, 120);
      else if (col === "acres") f.acres = num(cell);
      else if (col === "crops") f.crops = parseCrops(cell);
      else if (col === "stands") f.stands = num(cell) == null ? null : Math.min(200, Math.round(num(cell)!));
      else f[col] = yesNo(cell);
    });
    if (!f.name) skipped++;
    else fields.push(f);
  }
  return { fields, columns: [...new Set(columns.filter((c): c is Col => !!c))], skipped };
}

// ── Prep steps from the planting date ────────────────────────────────────────

export const PREP_PREFIX = "Dove prep: ";

export type PrepStep = { key: string; label: string; kind: HabitatKind; date: string };

/** The usual dove-field work around a planting date (adjustable after): burn down, bush hog, till, plant, weed
 *  control for sunflowers, then burn or mow strips when the seed is ready. */
export function prepPlan(crops: readonly string[], plantedOn: string, burn: boolean | null): PrepStep[] {
  const steps: PrepStep[] = [
    { key: "burndown", label: "Burn down (herbicide)", kind: "herbicide", date: addDays(plantedOn, -20) },
    { key: "bushhog", label: "Bush hog", kind: "mow", date: addDays(plantedOn, -13) },
    { key: "till", label: "Till", kind: "disc", date: plantedOn },
    { key: "plant", label: `Plant ${crops.map((c) => CROPS[c as CropId]?.label.toLowerCase() ?? c).join(" and ") || "the field"}`, kind: "food_plot", date: plantedOn },
  ];
  if (crops.includes("sunflower")) {
    steps.push({ key: "pre", label: "Pre-emergent", kind: "herbicide", date: plantedOn });
    steps.push({ key: "post", label: "Post-emergent", kind: "herbicide", date: addDays(plantedOn, 30) });
  }
  const win = readyWindow(crops, plantedOn);
  if (win) steps.push({ key: "strips", label: burn ? "Burn strips" : "Mow strips", kind: burn ? "burn" : "mow", date: win.from });
  return steps;
}

/** Prep work recorded for a field: what's done, and the next planned step. */
export function prepStatus(work: readonly HabitatWorkRow[], areaId: string) {
  // Only the prep plan; work logged from the card ("Dove work: Fed") isn't a prep step.
  const mine = work.filter((w) => w.area_id === areaId && !(w.notes ?? "").startsWith("Dove work: ")).sort((a, b) => a.date.localeCompare(b.date));
  const planned = mine.filter((w) => w.status === "planned");
  return { done: mine.length - planned.length, total: mine.length, next: planned[0] ?? null };
}

export const prepLabel = (w: Pick<HabitatWorkRow, "notes">) => (w.notes ?? "").split("\n")[0].replace(PREP_PREFIX, "") || "Prep";

// ── Scouting ─────────────────────────────────────────────────────────────────

export const ACTIVITIES = [
  { id: "feeding", label: "Feeding" },
  { id: "loafing", label: "Loafing" },
  { id: "flying", label: "Flying over" },
] as const;

/** Dove scouting on a field, newest first, with the change from the scout before. */
export function scoutSummary(marks: readonly GpsMarkRow[], areaId: string) {
  const list = marks
    .filter((m) => m.area_id === areaId && m.type === "sighting" && (m.species ?? "dove") === "dove")
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const last = list[0] ?? null;
  const prev = list[1] ?? null;
  const n = (m: GpsMarkRow | null) => m?.birds ?? 0;
  const trend: "up" | "down" | "flat" | null = last && prev ? (n(last) > n(prev) * 1.15 ? "up" : n(last) < n(prev) * 0.85 ? "down" : "flat") : null;
  return { list, last, trend };
}

// ── Stands and setup progress ────────────────────────────────────────────────

export const standCount = (a: Pick<HuntAreaRow, "stands" | "stand_count">) => (a.stands?.length ? a.stands.length : a.stand_count ?? 0);

export type SetupStep = { key: "fields" | "stands" | "crops"; label: string; done: boolean };

export function setupSteps(areas: readonly HuntAreaRow[]): SetupStep[] {
  const live = areas.filter((a) => !a.archived);
  return [
    { key: "fields", label: "Add your fields", done: live.length > 0 },
    { key: "stands", label: "Stands on each field", done: live.length > 0 && live.every((a) => standCount(a) > 0) },
    { key: "crops", label: "Crop and planting date", done: live.length > 0 && live.every((a) => a.crops.length > 0 && !!a.planted_on) },
  ];
}

// ── What a place hunts, and the Home nudge ───────────────────────────────────

export type GameId = "quail" | "dove" | "ducks" | "deer";
export const GAME: { id: GameId; label: string; icon: string; ready: boolean }[] = [
  { id: "quail", label: "Quail", icon: "egg", ready: true },
  { id: "dove", label: "Dove", icon: "flutter_dash", ready: true },
  { id: "ducks", label: "Ducks", icon: "water", ready: false },
  { id: "deer", label: "Deer", icon: "forest", ready: false },
];

export type DoveNudge = { id: string; icon: string; title: string; detail: string; href: string; cta: string };

/**
 * The one dove card Home shows, or null. Picked from the season and how far setup has got:
 * - no fields yet: "Hunting doves this fall?" Feb–Jul (any time once the place says it hunts dove; never if it said it doesn't);
 * - setup started but not finished: "Finish dove setup" with the next step;
 * - all set, Aug 10 – Sep 6: "Dove opener is close" (go scout).
 * Ids carry the year so a dismissal lasts one season.
 */
export function doveNudge({
  areas,
  today,
  game,
  canManage,
}: {
  areas: readonly HuntAreaRow[];
  today: string;
  game?: readonly string[] | null;
  canManage: boolean;
}): DoveNudge | null {
  const year = today.slice(0, 4);
  const md = today.slice(5, 10);
  const live = areas.filter((a) => !a.archived && a.kind === "dove_field");
  const says = game?.includes("dove");
  if (!live.length) {
    if (!canManage || (game?.length && !says)) return null;
    if (!says && (md < "02-01" || md > "07-31")) return null;
    return {
      id: `dove-start:${year}`,
      icon: "flutter_dash",
      title: says ? "Set up your dove fields" : "Hunting doves this fall?",
      detail: "Add your fields, stands and planting dates in about 5 minutes. Paste them from a spreadsheet if you keep one.",
      href: "/dove?setup=1",
      cta: "Start dove setup",
    };
  }
  const next = setupSteps(live).find((s) => !s.done);
  if (next && canManage)
    return {
      id: `dove-finish:${year}`,
      icon: "checklist",
      title: "Finish dove setup",
      detail: `Next: ${next.label.toLowerCase()}.`,
      href: `/dove?setup=${next.key}`,
      cta: "Pick up where you left off",
    };
  if (md >= "08-10" && md <= "09-06")
    return {
      id: `dove-opener:${year}`,
      icon: "visibility",
      title: "Dove opener is close",
      detail: `Scout your ${live.length === 1 ? "field" : `${live.length} fields`} in the evenings: where birds feed and loaf tells you where to put the guns.`,
      href: "/dove",
      cta: "Scout fields",
    };
  return null;
}

// ── Fields from land already on the map ──────────────────────────────────────

export type MappedCandidate = { key: string; name: string; from: "parcel" | "course"; boundary: BoundaryShape[]; acres: number; lat: number; lng: number };

/** Parcels and courses that already have an outline, offered as dove fields (skipping names already used). */
export function mappedCandidates(
  parcels: readonly BoundaryShape[] | null | undefined,
  courses: readonly Pick<CourseRow, "id" | "name" | "boundary">[],
  existing: readonly Pick<HuntAreaRow, "name">[],
): MappedCandidate[] {
  const taken = new Set(existing.map((a) => a.name.trim().toLowerCase()));
  const out: MappedCandidate[] = [];
  const add = (key: string, name: string, from: MappedCandidate["from"], shapes: BoundaryShape[]) => {
    const drawn = shapes.filter((s) => s.rings.length && s.rings[0].length >= 3);
    const b = shapesBounds(drawn);
    if (!b || !name.trim() || taken.has(name.trim().toLowerCase())) return;
    taken.add(name.trim().toLowerCase());
    const c = boundsCenter(b);
    out.push({ key, name: name.trim(), from, boundary: drawn.map((s) => ({ ...s, name: name.trim() })), acres: +totalAcres(drawn).toFixed(1), lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) });
  };
  (parcels ?? []).forEach((s, i) => add(`p:${s.id ?? i}`, s.name || `Parcel ${i + 1}`, "parcel", [s]));
  for (const c of courses) add(`c:${c.id}`, c.name, "course", c.boundary ?? []);
  return out;
}

// ── Work logged on a field (fed, mowed, burned…) and the bait clock ──────────

export const WORK_PREFIX = "Dove work: ";

export const FIELD_WORK: { id: string; label: string; icon: string; kind: HabitatKind; hint?: string }[] = [
  { id: "fed", label: "Fed", icon: "grain", kind: "other", hint: "Grain or seed put out (how much, what)" },
  { id: "feed_gone", label: "Feed all gone", icon: "check_circle", kind: "other", hint: "Every bit of grain eaten or cleaned up" },
  { id: "mowed", label: "Mowed", icon: "agriculture", kind: "mow" },
  { id: "disked", label: "Disked", icon: "landslide", kind: "disc" },
  { id: "burned", label: "Burned", icon: "local_fire_department", kind: "burn" },
  { id: "planted", label: "Planted", icon: "potted_plant", kind: "food_plot" },
  { id: "sprayed", label: "Sprayed", icon: "sanitizer", kind: "herbicide" },
  { id: "other", label: "Other", icon: "more_horiz", kind: "other" },
];

/** "Dove work: Fed\n50 lb milo" → "Fed"; prep rows ("Dove prep: Till") → "Till". */
export const workLabel = (w: Pick<HabitatWorkRow, "notes">) => {
  const first = (w.notes ?? "").split("\n")[0];
  return first.startsWith(WORK_PREFIX) ? first.slice(WORK_PREFIX.length) : first.replace(PREP_PREFIX, "") || "Work";
};
export const workDetail = (w: Pick<HabitatWorkRow, "notes">) => (w.notes ?? "").split("\n").slice(1).join(" ").trim();

/** Done work on one field, newest first (date, then when it was entered). */
export function fieldWork(work: readonly HabitatWorkRow[], areaId: string): HabitatWorkRow[] {
  return work
    .filter((w) => w.area_id === areaId && w.status === "done")
    .sort((a, b) => (a.date === b.date ? (b.created_at ?? "").localeCompare(a.created_at ?? "") : b.date.localeCompare(a.date)));
}

/** Days after the last feed is gone before doves may be hunted there (50 CFR 20.21(i)). States can be stricter. */
export const BAIT_DAYS = 10;

export type BaitStatus =
  | { state: "baited"; fedOn: string }
  | { state: "waiting"; goneOn: string; clearOn: string }
  | { state: "clear"; clearOn: string };

/**
 * From the field's log: grain out and not logged gone → baited; logged gone → clear 10 days later.
 * Null when the field has never been fed, or it cleared more than 30 days ago.
 */
export function baitStatus(work: readonly HabitatWorkRow[], areaId: string, today: string): BaitStatus | null {
  const log = fieldWork(work, areaId);
  const fed = log.find((w) => workLabel(w) === "Fed");
  if (!fed) return null;
  const gone = log.find((w) => workLabel(w) === "Feed all gone");
  if (!gone || log.indexOf(gone) > log.indexOf(fed)) return { state: "baited", fedOn: fed.date };
  const clearOn = addDays(gone.date, BAIT_DAYS);
  if (today < clearOn) return { state: "waiting", goneOn: gone.date, clearOn };
  return today <= addDays(clearOn, 30) ? { state: "clear", clearOn } : null;
}
