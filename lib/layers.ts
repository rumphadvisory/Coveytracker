// Map layers: which kinds of things show on the map, and over what stretch of time.
// Pure helpers shared by the Map page and tests.
import { seasonForDate } from "./seasons.ts";

export type LayerKey = "parcels" | "courses" | "work" | "coveys" | "contacts" | "routes" | "counts" | "scout" | "game" | "dove";

export const LAYERS: { key: LayerKey; label: string; icon: string; hint: string }[] = [
  { key: "parcels", label: "Parcels", icon: "border_outer", hint: "Farm parcel outlines" },
  { key: "courses", label: "Courses", icon: "landscape", hint: "Course outlines, one color each" },
  { key: "work", label: "Habitat work", icon: "local_fire_department", hint: "Burns, mowing, food plots… (planned dashed)" },
  { key: "coveys", label: "Coveys", icon: "location_on", hint: "Solid = pointed, ring = flushed, dark rim = shot" },
  { key: "contacts", label: "Dog contacts", icon: "pets", hint: "Blue dots" },
  { key: "routes", label: "Routes", icon: "route", hint: "Your route white, each dog its own color" },
  { key: "counts", label: "Covey counts", icon: "hearing", hint: "Fall listening points" },
  { key: "scout", label: "Scout notes", icon: "explore", hint: "Habitat notes by category" },
  { key: "game", label: "Other game", icon: "flutter_dash", hint: "Woodcock, turkey, doves, predators… by species" },
  { key: "dove", label: "Dove fields", icon: "grass", hint: "Field outlines (gold) and numbered stands" },
];

export type Layers = Record<LayerKey, boolean>;
export const DEFAULT_LAYERS: Layers = { parcels: true, courses: true, work: false, coveys: true, contacts: true, routes: false, counts: false, scout: true, game: true, dove: true };

/** Saved per device; anything missing or unreadable falls back to the defaults. */
export function parseLayers(raw: string | null): Layers {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Record<string, unknown>>) : {};
    const out = { ...DEFAULT_LAYERS };
    for (const k of Object.keys(DEFAULT_LAYERS) as LayerKey[]) if (typeof v[k] === "boolean") out[k] = v[k] as boolean;
    return out;
  } catch {
    return { ...DEFAULT_LAYERS };
  }
}

export type RangePreset = "season" | "last30" | "lastSeason" | "all" | "custom";
export type DateRange = { from: string | null; to: string | null };

/** Season "2026-2027" runs Aug 1 2026 – Jul 31 2027. */
export function seasonRange(season: string): DateRange {
  const y = Number(season.slice(0, 4));
  return { from: `${y}-08-01`, to: `${y + 1}-07-31` };
}

export function rangeFor(preset: RangePreset, today: string, custom: DateRange = { from: null, to: null }): DateRange {
  const season = seasonForDate(today);
  if (preset === "season") return seasonRange(season);
  if (preset === "lastSeason") return seasonRange(`${Number(season.slice(0, 4)) - 1}-${season.slice(0, 4)}`);
  if (preset === "last30") {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    return { from: d.toISOString().slice(0, 10), to: today };
  }
  if (preset === "custom") return custom;
  return { from: null, to: null };
}

/** Is a date (YYYY-MM-DD, or an ISO timestamp: its local date part) inside the range? Open ends always match. */
export function inRange(date: string | null | undefined, r: DateRange): boolean {
  if (!date) return r.from == null && r.to == null;
  const d = date.length > 10 ? localDay(date) : date;
  return (!r.from || d >= r.from) && (!r.to || d <= r.to);
}

function localDay(iso: string): string {
  const t = new Date(iso);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}
