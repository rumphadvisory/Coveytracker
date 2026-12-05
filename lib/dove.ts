// Dove module: shoots on dove fields, the live hit/miss counter, season numbers and field prep timing.
// Pure functions (plus the live session in localStorage) so they can be unit tested.
import type { DoveShootRow } from "../types/database";

/** Federal daily bag for mourning and white-winged doves combined. States can't go higher; always verify. */
export const DOVE_BAG = 15;

type Shoot = Pick<
  DoveShootRow,
  | "date"
  | "field"
  | "guns"
  | "birds"
  | "shells"
  | "my_birds"
  | "my_shells"
  | "hours"
>;

export interface DoveTotals {
  shoots: number;
  birds: number;
  gunDays: number;
  /** Party birds per gun, averaged over shoots (null with no shoots). */
  birdsPerGun: number | null;
  /** Shells per bird where shells were counted (null when none were). */
  shellsPerBird: number | null;
  /** Your own birds and shells from the live counter. */
  myBirds: number;
  myShells: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function doveTotals(shoots: Shoot[]): DoveTotals {
  let birds = 0,
    gunDays = 0,
    shellBirds = 0,
    shells = 0,
    myBirds = 0,
    myShells = 0;
  for (const s of shoots) {
    birds += s.birds;
    gunDays += Math.max(1, s.guns);
    if (s.shells != null && s.shells > 0) {
      shells += s.shells;
      shellBirds += s.birds;
    }
    myBirds += s.my_birds ?? 0;
    myShells += s.my_shells ?? 0;
  }
  return {
    shoots: shoots.length,
    birds,
    gunDays,
    birdsPerGun: gunDays ? round1(birds / gunDays) : null,
    shellsPerBird: shellBirds ? round1(shells / shellBirds) : null,
    myBirds,
    myShells,
  };
}

export interface FieldStats {
  field: string;
  shoots: number;
  birds: number;
  birdsPerGun: number;
  last: string;
}

/** Each field's record, best birds-per-gun first. Shoots without a field are grouped as "No field named". */
export function fieldStats(shoots: Shoot[]): FieldStats[] {
  const by = new Map<
    string,
    { shoots: number; birds: number; guns: number; last: string }
  >();
  for (const s of shoots) {
    const k = s.field?.trim() || "No field named";
    const f = by.get(k) ?? { shoots: 0, birds: 0, guns: 0, last: s.date };
    f.shoots++;
    f.birds += s.birds;
    f.guns += Math.max(1, s.guns);
    if (s.date > f.last) f.last = s.date;
    by.set(k, f);
  }
  return [...by]
    .map(([field, f]) => ({
      field,
      shoots: f.shoots,
      birds: f.birds,
      birdsPerGun: round1(f.birds / f.guns),
      last: f.last,
    }))
    .sort((a, b) => b.birdsPerGun - a.birdsPerGun || b.birds - a.birds);
}

/** "2.4 shells per bird" style shooting average for the live counter. */
export function shellsPerBird(birds: number, shells: number): number | null {
  return birds > 0 ? round1(shells / birds) : null;
}

/** Where you stand against the daily bag. */
export function bagNote(
  birds: number,
  bag = DOVE_BAG,
): { left: number; full: boolean; text: string } {
  const left = Math.max(0, bag - birds);
  return {
    left,
    full: birds >= bag,
    text: birds >= bag ? "Limit reached" : `${birds} of ${bag}`,
  };
}

// ---- Live shoot (the counter on the field) ---------------------------------------------------------

export interface LiveShoot {
  propertyId: string;
  startedAt: string;
  field: string;
  courseId: string | null;
  parcelId: string | null;
  lat: number | null;
  lng: number | null;
  guns: number;
  hits: number;
  misses: number;
  /** Last taps, newest last, for undo. */
  log: ("hit" | "miss")[];
  weather?: { weather: string; temperature: string; wind: string };
}

const key = (propertyId: string) => `ct:dove:${propertyId}`;

export function loadLive(propertyId: string): LiveShoot | null {
  try {
    const raw = localStorage.getItem(key(propertyId));
    return raw ? (JSON.parse(raw) as LiveShoot) : null;
  } catch {
    return null;
  }
}
export function saveLive(s: LiveShoot) {
  try {
    localStorage.setItem(key(s.propertyId), JSON.stringify(s));
  } catch {}
}
export function clearLive(propertyId: string) {
  try {
    localStorage.removeItem(key(propertyId));
  } catch {}
}

export function tap(s: LiveShoot, what: "hit" | "miss"): LiveShoot {
  return {
    ...s,
    hits: s.hits + (what === "hit" ? 1 : 0),
    misses: s.misses + (what === "miss" ? 1 : 0),
    log: [...s.log, what].slice(-200),
  };
}
export function undo(s: LiveShoot): LiveShoot {
  const last = s.log[s.log.length - 1];
  if (!last) return s;
  return {
    ...s,
    hits: s.hits - (last === "hit" ? 1 : 0),
    misses: s.misses - (last === "miss" ? 1 : 0),
    log: s.log.slice(0, -1),
  };
}

/** Hours since start, to the nearest quarter (min 0.25). */
export function liveHours(startedAt: string, now = Date.now()): number {
  const h = (now - new Date(startedAt).getTime()) / 3_600_000;
  return Math.max(0.25, Math.round(h * 4) / 4);
}

// ---- Field prep ------------------------------------------------------------------------------------

export interface PrepStep {
  /** Days before the opener. */
  daysBefore: number;
  title: string;
  detail: string;
  date?: string;
}

/** Typical dove field timeline, counted back from an opening day (dates filled in when one is given). */
export function prepTimeline(opener?: string | null): PrepStep[] {
  const steps: PrepStep[] = [
    {
      daysBefore: 110,
      title: "Plant sunflowers",
      detail:
        "Black oil or dove-specific sunflowers need about 90–110 days to mature and dry down.",
    },
    {
      daysBefore: 75,
      title: "Plant browntop millet",
      detail:
        "Matures in about 60–75 days. Stagger plantings for seed through the season.",
    },
    {
      daysBefore: 45,
      title: "Plant or top-dress wheat strips",
      detail:
        "Optional. Check your state's rules on top-sown grain before you plant.",
    },
    {
      daysBefore: 21,
      title: "Mow or disc strips",
      detail:
        "Manipulate standing crops in strips so seed hits clean ground. Leave some standing for later segments.",
    },
    {
      daysBefore: 7,
      title: "Scout and count birds",
      detail:
        "Note flight lines, roost trees and water. Log doves in Scout → Other game.",
    },
    {
      daysBefore: 0,
      title: "Opening day",
      detail:
        "Set stands on flight lines, keep the bag and shells honest in the live counter.",
    },
  ];
  if (!opener) return steps;
  const d0 = new Date(`${opener}T12:00:00`);
  return steps.map((s) => {
    const d = new Date(d0.getTime() - s.daysBefore * 86_400_000);
    return {
      ...s,
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    };
  });
}
