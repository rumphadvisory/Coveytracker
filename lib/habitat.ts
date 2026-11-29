// Habitat work: what was done on the land (fire, mowing, food plots…), when, where and how much,
// plus a simple burn-rotation view. Pure functions; the page and tests share them.
import type { CourseRow, HabitatKind, HabitatWorkRow, PropertyRow } from "../types/database.ts";
import { seasonForDate } from "./seasons.ts";
import { containsPoint, shapeAcres, shapesBounds, boundsCenter, totalAcres } from "./geo.ts";

export const HABITAT_KINDS: Record<HabitatKind, { label: string; icon: string; color: string; hint: string }> = {
  burn: { label: "Prescribed fire", icon: "local_fire_department", color: "#e8590c", hint: "Burn unit, firebreaks, conditions" },
  mow: { label: "Mowing / chopping", icon: "agriculture", color: "#94d82d", hint: "Roller-chop, bush-hog, strips" },
  disc: { label: "Discing", icon: "grid_on", color: "#c08a4f", hint: "Fallow strips for ragweed and forbs" },
  food_plot: { label: "Food plot", icon: "grass", color: "#40c057", hint: "Crop, seed rate, fertilizer" },
  timber: { label: "Timber work", icon: "forest", color: "#2b8a3e", hint: "Thinning, hardwood removal" },
  herbicide: { label: "Herbicide", icon: "science", color: "#be4bdb", hint: "Product, rate, target species" },
  predator: { label: "Predator control", icon: "pest_control", color: "#495057", hint: "Trapping, nest predators" },
  water: { label: "Water", icon: "water_drop", color: "#228be6", hint: "Waterers, ponds, wetlands" },
  other: { label: "Other", icon: "construction", color: "#868e96", hint: "Roads, firebreaks, anything else" },
};
export const KIND_ORDER = Object.keys(HABITAT_KINDS) as HabitatKind[];

/** Acres for an entry: the drawn area wins, then what was typed. */
export function workAcres(w: Pick<HabitatWorkRow, "area" | "acres">): number {
  if (w.area?.length) return totalAcres(w.area);
  return Number(w.acres) || 0;
}

/** Where to pin an entry: its own point, else the middle of its area. */
export function workPoint(w: Pick<HabitatWorkRow, "area" | "lat" | "lng">): { lat: number; lng: number } | null {
  if (w.lat != null && w.lng != null) return { lat: w.lat, lng: w.lng };
  const b = shapesBounds(w.area);
  return b ? boundsCenter(b) : null;
}

/** The course an area or point falls in (so entries line up with burn units automatically). */
export function courseAt(courses: CourseRow[], point: { lat: number; lng: number } | null): CourseRow | null {
  if (!point) return null;
  return courses.find((c) => c.boundary?.length && containsPoint(c.boundary, point.lat, point.lng)) ?? null;
}

export type SeasonTotals = { season: string; byKind: Partial<Record<HabitatKind, { count: number; acres: number }>>; entries: number };

/** Completed work per season, newest season first. */
export function seasonTotals(work: HabitatWorkRow[]): SeasonTotals[] {
  const map = new Map<string, SeasonTotals>();
  for (const w of work) {
    if (w.status !== "done") continue;
    const s = w.season || seasonForDate(w.date);
    const t = map.get(s) ?? { season: s, byKind: {}, entries: 0 };
    const k = (t.byKind[w.kind] ??= { count: 0, acres: 0 });
    k.count++;
    k.acres += workAcres(w);
    t.entries++;
    map.set(s, t);
  }
  return [...map.values()].sort((a, b) => b.season.localeCompare(a.season));
}

export type BurnUnit = { id: string; name: string; acres: number; lastBurn: string | null; seasonsSince: number | null };

const seasonStartYear = (s: string) => Number(s.slice(0, 4));

/**
 * Burn rotation by course (the usual burn unit). A course counts as burned by an entry linked to it
 * or whose area sits in it. Oldest / never-burned first, so the next units to burn are on top.
 */
export function burnUnits(courses: CourseRow[], work: HabitatWorkRow[], today: string): BurnUnit[] {
  const nowSeason = seasonStartYear(seasonForDate(today));
  const burns = work.filter((w) => w.kind === "burn" && w.status === "done");
  return courses
    .map((c) => {
      const mine = burns.filter((w) => w.course_id === c.id || (!w.course_id && courseAt([c], workPoint(w))));
      const last = mine.map((w) => w.date).sort().pop() ?? null;
      return {
        id: c.id,
        name: c.name,
        acres: c.boundary?.length ? totalAcres(c.boundary) : Number(c.acres) || 0,
        lastBurn: last,
        seasonsSince: last ? nowSeason - seasonStartYear(seasonForDate(last)) : null,
      };
    })
    .sort((a, b) => (b.seasonsSince ?? 99) - (a.seasonsSince ?? 99) || a.name.localeCompare(b.name));
}

/**
 * Share of the property burned this season. Common bobwhite guidance is to burn roughly a third to
 * half of the upland pine each year (a 2–3 year rotation), so most ground is never more than a few
 * seasons from fire. Returns null when the property's size isn't known.
 */
export function burnedShare(property: Pick<PropertyRow, "boundary">, courses: CourseRow[], work: HabitatWorkRow[], season: string) {
  const total = property.boundary?.length
    ? totalAcres(property.boundary)
    : courses.reduce((s, c) => s + (c.boundary?.length ? totalAcres(c.boundary) : Number(c.acres) || 0), 0);
  const burned = work.filter((w) => w.kind === "burn" && w.status === "done" && w.season === season).reduce((s, w) => s + workAcres(w), 0);
  if (!total) return null;
  const share = Math.min(1, burned / total);
  return { burned, total, share, note: rotationNote(share) };
}

export function rotationNote(share: number): string {
  if (share >= 0.5) return "Over half burned this season: a fast rotation. Keep some unburned cover for nesting and escape.";
  if (share >= 0.3) return "On pace for a 2–3 year burn rotation, the usual target for bobwhite ground.";
  if (share > 0) return "Under a third burned so far. Most bobwhite guidance aims for about a third to half each year.";
  return "Nothing burned yet this season. Most bobwhite guidance aims for about a third to half each year.";
}

/** Planned work, soonest first (Burn plan). */
export function plannedWork(work: HabitatWorkRow[]): HabitatWorkRow[] {
  return work.filter((w) => w.status === "planned").sort((a, b) => a.date.localeCompare(b.date));
}

/** Plain-text line for copying into a report or email. */
export function describeWork(w: HabitatWorkRow, courseName: (id: string | null) => string): string {
  const acres = workAcres(w);
  const where = w.course_id ? ` on ${courseName(w.course_id)}` : "";
  return `${w.date} · ${HABITAT_KINDS[w.kind].label}${where}${acres ? ` · ${acres.toFixed(acres < 10 ? 1 : 0)} ac` : ""}${w.status === "planned" ? " (planned)" : ""}${w.notes ? ` · ${w.notes}` : ""}`;
}

export { shapeAcres };
