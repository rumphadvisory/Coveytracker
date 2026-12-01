// Daily bag limits for a place, from the state's wild-bird season (lib/regulations.ts).
import { STATES, effectiveSeason, stateAt } from "./regulations.ts";
import { seasonForDate } from "./seasons.ts";
import type { HuntingSeason } from "../types/database.ts";

/**
 * The daily bag limit that applies on a place for a date: from the state's wild-bird season, if
 * the state is known (saved season or the place's location). Null for preserves, unknown states,
 * or states whose limit isn't in the table.
 */
export function bagLimit(
  p: { lat: number | null; lng: number | null; hunting_season?: HuntingSeason | null },
  dateISO: string,
): { limit: number; state: string; stateName: string } | null {
  const season = seasonForDate(dateISO);
  const located = p.lat != null && p.lng != null ? stateAt(p.lat, p.lng) : null;
  const eff = effectiveSeason(p.hunting_season, season, located);
  if (eff.type !== "wild" || !eff.state) return null;
  const rules = STATES[eff.state];
  const bag = rules?.wild[season]?.bag;
  return bag ? { limit: bag, state: eff.state, stateName: rules.name } : null;
}

/** Where a day's bag stands against the limit. */
export function bagStatus(birds: number, limit: number) {
  return { birds, limit, left: Math.max(0, limit - birds), over: birds > limit, atLimit: birds === limit };
}
