// Quail season dates by state, used to suggest a property's season. Agencies publish these as web
// pages and PDF booklets (no data feeds), so this table is maintained by hand and re-checked
// against the official sources before each season. A manager always confirms the dates.
import { containsPoint } from "./geo.ts";
import { STATE_SHAPES } from "./stateShapes.ts";
import type { HuntingSeason } from "../types/database";

export type SeasonType = "wild" | "preserve";

export interface SeasonPreset {
  start: string; // YYYY-MM-DD
  end: string;
  /** Daily bag (wild birds); null where not set or not verified. */
  bag: number | null;
  /** Official page to confirm against. */
  source: string;
  /** "official" = read from the agency's own page/rule; "verify" = proposed or from secondary sources. */
  status: "official" | "verify";
  note?: string;
}

export interface StateRules {
  code: string;
  name: string;
  agency: string;
  /** Season presets by hunting season ("2026-2027"). */
  wild: Record<string, SeasonPreset>;
  /** Licensed shooting-preserve season for pen-raised birds, if the state sets a fixed window. */
  preserve?: { startMonthDay: string; endMonthDay: string; source: string; note: string };
}

export const STATES: Record<string, StateRules> = {
  GA: {
    code: "GA",
    name: "Georgia",
    agency: "Georgia DNR Wildlife Resources",
    wild: {
      "2026-2027": {
        start: "2026-11-14",
        end: "2027-02-28",
        bag: 12,
        source: "https://georgiawildlife.com/hunting/regulations",
        status: "official",
        note: "Second Saturday in November through the end of February. Lower limits on WMAs.",
      },
    },
    preserve: {
      startMonthDay: "10-01",
      endMonthDay: "03-31",
      source: "https://georgiawildlife.com/hunting/regulations",
      note: "Licensed shooting preserves: pen-raised birds October 1 – March 31 (O.C.G.A. § 27-3-112).",
    },
  },
  AL: {
    code: "AL",
    name: "Alabama",
    agency: "Alabama Dept. of Conservation and Natural Resources",
    wild: {
      "2026-2027": {
        start: "2026-11-07",
        end: "2027-02-28",
        bag: 8,
        source: "https://www.outdooralabama.com/seasons-and-bag-limits/bobwhite-quail-season",
        status: "official",
        note: "First Saturday in November through the last day of February. Closed on Bankhead National Forest.",
      },
    },
    preserve: {
      startMonthDay: "10-01",
      endMonthDay: "03-31",
      source: "https://www.outdooralabama.com/what-hunt/quail-hunting-alabama",
      note: "Licensed preserves: pen-raised birds October 1 – March 31, no daily limit on released birds (Code of Ala. § 9-11-414).",
    },
  },
  FL: {
    code: "FL",
    name: "Florida",
    agency: "Florida Fish and Wildlife Conservation Commission",
    wild: {
      "2026-2027": {
        start: "2026-11-14",
        end: "2027-03-07",
        bag: 12,
        source: "https://myfwc.com/hunting/quail/",
        status: "official",
        note: "Statewide outside WMAs; WMA dates differ.",
      },
    },
  },
  SC: {
    code: "SC",
    name: "South Carolina",
    agency: "South Carolina DNR",
    wild: {
      "2026-2027": {
        start: "2026-11-23",
        end: "2027-03-01",
        bag: 12,
        source: "https://dnr.sc.gov/wildlife/species/quail.html",
        status: "verify",
        note: "Monday before Thanksgiving through March 1 (private land); WMAs close Feb 28.",
      },
    },
  },
  NC: {
    code: "NC",
    name: "North Carolina",
    agency: "NC Wildlife Resources Commission",
    wild: {
      "2026-2027": {
        start: "2026-11-21",
        end: "2027-02-28",
        bag: 6,
        source: "https://www.ncwildlife.gov/regulations",
        status: "verify",
        note: "Dates from the 2026-27 season-dates-at-a-glance (marked tentative).",
      },
    },
  },
  MS: {
    code: "MS",
    name: "Mississippi",
    agency: "Mississippi Dept. of Wildlife, Fisheries and Parks",
    wild: {
      "2026-2027": {
        start: "2026-11-26",
        end: "2027-03-07",
        bag: 8,
        source: "https://www.mdwfp.com/quail",
        status: "verify",
        note: "From proposed 2026-27 seasons; confirm in the final digest.",
      },
    },
  },
  TN: {
    code: "TN",
    name: "Tennessee",
    agency: "Tennessee Wildlife Resources Agency",
    wild: {
      "2026-2027": {
        start: "2026-11-07",
        end: "2027-02-28",
        bag: 6,
        source: "https://www.tn.gov/twra/hunting/small-game-regulations.html",
        status: "official",
        note: "WMAs: Nov 1 – Jan 15 unless otherwise noted.",
      },
    },
  },
  TX: {
    code: "TX",
    name: "Texas",
    agency: "Texas Parks and Wildlife Department",
    wild: {
      "2026-2027": {
        start: "2026-11-01",
        end: "2027-02-28",
        bag: 15,
        source: "https://tpwd.texas.gov/regulations/outdoor-annual/hunting/2026-2027-hunting-season-dates",
        status: "official",
        note: "15 daily combined (bobwhite, scaled, Gambel's); Upland Game Bird Endorsement required.",
      },
    },
  },
  OK: {
    code: "OK",
    name: "Oklahoma",
    agency: "Oklahoma Dept. of Wildlife Conservation",
    wild: {
      "2026-2027": {
        start: "2026-11-14",
        end: "2027-02-15",
        bag: 10,
        source: "https://www.wildlifedepartment.com/hunting/regs",
        status: "verify",
        note: "Some WMAs close to nonresidents after January 31.",
      },
    },
  },
  KS: {
    code: "KS",
    name: "Kansas",
    agency: "Kansas Dept. of Wildlife and Parks",
    wild: {
      "2026-2027": {
        start: "2026-11-14",
        end: "2027-01-31",
        bag: 8,
        source: "https://ksoutdoors.gov/Hunting/When-to-Hunt",
        status: "verify",
      },
    },
  },
};

/** States we can recognize from a location but have no preset for yet. */
const STATE_NAMES: Record<string, string> = {
  LA: "Louisiana",
  AR: "Arkansas",
  VA: "Virginia",
  KY: "Kentucky",
  MO: "Missouri",
};

export function stateName(code: string | null | undefined): string {
  return (code && (STATES[code]?.name ?? STATE_NAMES[code])) || "";
}

/** Every state the picker offers, by name. */
export const STATE_OPTIONS: { code: string; name: string }[] = Object.keys(STATE_SHAPES)
  .map((code) => ({ code, name: stateName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Which state a point is in (from simplified outlines; the manager confirms). */
export function stateAt(lat: number, lng: number): string | null {
  for (const [code, rings] of Object.entries(STATE_SHAPES)) {
    if (containsPoint(rings.map((ring) => ({ name: code, rings: [ring] })), lat, lng)) return code;
  }
  return null;
}

export type { HuntingSeason } from "../types/database";

/** Suggested dates for a state, season type and hunting season, or null if there's no preset. */
export function suggestSeason(state: string | null, type: SeasonType, season: string): (SeasonPreset & { type: SeasonType }) | null {
  const rules = state ? STATES[state] : undefined;
  if (!rules) return null;
  const y = Number(season.slice(0, 4));
  if (type === "preserve") {
    if (!rules.preserve) return null;
    const startYear = Number(rules.preserve.startMonthDay.slice(0, 2)) >= 8 ? y : y + 1;
    const endYear = Number(rules.preserve.endMonthDay.slice(0, 2)) >= 8 ? y : y + 1;
    return {
      type,
      start: `${startYear}-${rules.preserve.startMonthDay}`,
      end: `${endYear}-${rules.preserve.endMonthDay}`,
      bag: null,
      source: rules.preserve.source,
      status: "verify",
      note: rules.preserve.note,
    };
  }
  const preset = rules.wild[season];
  return preset ? { ...preset, type } : null;
}

/**
 * Typical Southeast season used when a property hasn't set its dates: the Saturday nearest
 * November 15 through the end of February.
 */
export function defaultSeason(season: string): { start: string; end: string } {
  const y = Number(season.slice(0, 4));
  let offset = 6 - new Date(y, 10, 15).getDay(); // days to the next Saturday
  if (offset > 3) offset -= 7; // nearer to go back
  const sat = new Date(y, 10, 15 + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastFeb = new Date(y + 1, 2, 0).getDate();
  return { start: `${y}-${pad(sat.getMonth() + 1)}-${pad(sat.getDate())}`, end: `${y + 1}-02-${pad(lastFeb)}` };
}

/** The dates to use: the property's confirmed season if it's this season's, else a suggestion. */
export function effectiveSeason(
  saved: HuntingSeason | null | undefined,
  season: string,
  fallbackState: string | null,
): { start: string; end: string; confirmed: boolean; type: SeasonType; state: string | null; stale: boolean } {
  if (saved && saved.season === season) return { start: saved.start, end: saved.end, confirmed: true, type: saved.type, state: saved.state, stale: false };
  const state = saved?.state ?? fallbackState;
  const type = saved?.type ?? "wild";
  const s = suggestSeason(state, type, season) ?? suggestSeason(state, "wild", season);
  const d = s ?? defaultSeason(season);
  return { start: d.start, end: d.end, confirmed: false, type, state, stale: !!saved };
}
