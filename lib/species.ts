// Other game seen in the field: woodcock flushed on a quail hunt, turkeys on a scouting walk, a coyote crossing a
// course. Saved as gps_marks type "sighting" with `species`, `category` = how (flushed/seen/heard) and `birds` = how
// many. Quail stats never count them. The same species ids are the seed for later modules (dove fields, waterfowl).
import type { GpsMarkRow } from "../types/database";

export type SpeciesGroup =
  | "upland"
  | "migratory"
  | "waterfowl"
  | "game"
  | "predator";

export interface SpeciesInfo {
  id: string;
  label: string;
  /** Plural for tallies ("3 woodcock", "2 coyotes"). */
  plural: string;
  group: SpeciesGroup;
  color: string;
  icon: string;
}

export const SPECIES: SpeciesInfo[] = [
  {
    id: "woodcock",
    label: "Woodcock",
    plural: "woodcock",
    group: "migratory",
    color: "#9c6b30",
    icon: "flutter_dash",
  },
  {
    id: "snipe",
    label: "Snipe",
    plural: "snipe",
    group: "migratory",
    color: "#b08a4a",
    icon: "flutter_dash",
  },
  {
    id: "dove",
    label: "Mourning dove",
    plural: "doves",
    group: "migratory",
    color: "#8e7cc3",
    icon: "flutter_dash",
  },
  {
    id: "turkey",
    label: "Wild turkey",
    plural: "turkeys",
    group: "upland",
    color: "#6b4226",
    icon: "raven",
  },
  {
    id: "pheasant",
    label: "Pheasant",
    plural: "pheasants",
    group: "upland",
    color: "#b5482a",
    icon: "raven",
  },
  {
    id: "grouse",
    label: "Grouse",
    plural: "grouse",
    group: "upland",
    color: "#7d6a4f",
    icon: "raven",
  },
  {
    id: "duck",
    label: "Ducks",
    plural: "ducks",
    group: "waterfowl",
    color: "#2b8a8a",
    icon: "water",
  },
  {
    id: "goose",
    label: "Geese",
    plural: "geese",
    group: "waterfowl",
    color: "#5c7080",
    icon: "water",
  },
  {
    id: "rabbit",
    label: "Rabbit",
    plural: "rabbits",
    group: "game",
    color: "#a08060",
    icon: "cruelty_free",
  },
  {
    id: "deer",
    label: "Deer",
    plural: "deer",
    group: "game",
    color: "#8a6d3b",
    icon: "forest",
  },
  {
    id: "hog",
    label: "Feral hog",
    plural: "hogs",
    group: "predator",
    color: "#4a3b33",
    icon: "warning",
  },
  {
    id: "coyote",
    label: "Coyote",
    plural: "coyotes",
    group: "predator",
    color: "#7a4e9c",
    icon: "pets",
  },
  {
    id: "bobcat",
    label: "Bobcat",
    plural: "bobcats",
    group: "predator",
    color: "#8a3aa0",
    icon: "pets",
  },
  {
    id: "fox",
    label: "Fox",
    plural: "foxes",
    group: "predator",
    color: "#c2410c",
    icon: "pets",
  },
  {
    id: "raptor",
    label: "Hawk or owl",
    plural: "hawks and owls",
    group: "predator",
    color: "#3f3f46",
    icon: "owl",
  },
  {
    id: "other",
    label: "Other",
    plural: "other",
    group: "game",
    color: "#6b7280",
    icon: "visibility",
  },
];

export const GROUP_LABELS: Record<SpeciesGroup, string> = {
  migratory: "Migratory birds",
  upland: "Upland birds",
  waterfowl: "Waterfowl",
  game: "Other game",
  predator: "Predators",
};

const BY_ID = new Map(SPECIES.map((s) => [s.id, s]));
const OTHER = BY_ID.get("other")!;

export const speciesInfo = (id: string | null | undefined): SpeciesInfo =>
  (id && BY_ID.get(id)) || OTHER;

export type SightingHow = "flushed" | "seen" | "heard";
export const SIGHTING_HOW: { id: SightingHow; label: string; icon: string }[] =
  [
    { id: "flushed", label: "Flushed", icon: "air" },
    { id: "seen", label: "Seen", icon: "visibility" },
    { id: "heard", label: "Heard", icon: "hearing" },
  ];
/** Quick picks for how many (null = not counted). */
export const SIGHTING_COUNTS: (number | null)[] = [null, 1, 2, 3, 5, 10, 25];

export const isSighting = (m: Pick<GpsMarkRow, "type">) =>
  m.type === "sighting";

/** "Woodcock flushed · 2", "Coyote seen". */
export function sightingTitle(
  m: Pick<GpsMarkRow, "species" | "category" | "birds">,
): string {
  const s = speciesInfo(m.species);
  const how = SIGHTING_HOW.find(
    (h) => h.id === m.category,
  )?.label.toLowerCase();
  return `${s.label}${how ? ` ${how}` : ""}${m.birds && m.birds > 1 ? ` · ${m.birds}` : ""}`;
}

export interface SpeciesTally {
  species: SpeciesInfo;
  /** Times recorded. */
  sightings: number;
  /** Animals counted (each sighting counts at least 1). */
  animals: number;
}

/** Sightings grouped by species, most recorded first. */
export function sightingTally(
  marks: Pick<GpsMarkRow, "type" | "species" | "birds">[],
): SpeciesTally[] {
  const by = new Map<string, SpeciesTally>();
  for (const m of marks) {
    if (m.type !== "sighting") continue;
    const s = speciesInfo(m.species);
    const t = by.get(s.id) ?? { species: s, sightings: 0, animals: 0 };
    t.sightings++;
    t.animals += Math.max(1, m.birds ?? 1);
    by.set(s.id, t);
  }
  return [...by.values()].sort(
    (a, b) =>
      b.sightings - a.sightings ||
      a.species.label.localeCompare(b.species.label),
  );
}

/** "4 woodcock, 2 turkeys, 1 coyote" (animals counted). */
export function tallyText(t: SpeciesTally[]): string {
  return t
    .map(
      (x) =>
        `${x.animals} ${x.animals === 1 ? x.species.label.toLowerCase() : x.species.plural}`,
    )
    .join(", ");
}
