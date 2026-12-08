// Places: what a "property" row is to the person using it. Owned or managed land gets the full
// management toolkit; hunter places (public land, a lease or a friend's land) get the hunting and
// scouting tools without the land-management ones (harvest budgets from fall counts, habitat work,
// burn calendars), which belong to whoever manages that ground. Pure and light (the nav imports it).

export type PlaceKind = "property" | "public_land" | "lease" | "preserve";

export const PLACE_KINDS: Record<
  PlaceKind,
  { label: string; short: string; icon: string; hint: string }
> = {
  property: {
    label: "Land I own or manage",
    short: "Property",
    icon: "home_work",
    hint: "A plantation, farm or private ground you manage for quail.",
  },
  public_land: {
    label: "Public land I hunt",
    short: "Public land",
    icon: "forest",
    hint: "A WMA, national forest or other public area.",
  },
  lease: {
    label: "A lease or a friend's land",
    short: "Lease or guest",
    icon: "key",
    hint: "Ground you hunt but don't manage.",
  },
  preserve: {
    label: "A shooting preserve",
    short: "Preserve",
    icon: "storefront",
    hint: "Licensed preserve: bird purchases, releases and the hunter register.",
  },
};

/** Kinds offered when setting up a place. */
export const SETUP_KINDS: PlaceKind[] = ["property", "preserve", "public_land", "lease"];

export const placeKind = (
  p: { kind?: string | null } | null | undefined,
): PlaceKind =>
  p?.kind && p.kind in PLACE_KINDS ? (p.kind as PlaceKind) : "property";

/** Public land, leases and guest spots: hunting tools, no land management. */
export const isHunterPlace = (
  p: { kind?: string | null } | null | undefined,
) => {
  const k = placeKind(p);
  return k === "public_land" || k === "lease";
};

/** Pages that are about managing the land, hidden on hunter places. */
export const LAND_ONLY_PAGES = ["/counts", "/habitat", "/harvest"];

/** Words that change on hunter places. */
export function placeWords(p: { kind?: string | null } | null | undefined) {
  const hunter = isHunterPlace(p);
  return {
    place: hunter ? "place" : "property",
    Place: hunter ? "Place" : "Property",
    team: hunter ? "hunting group" : "team",
    Team: hunter ? "Hunting group" : "Team",
    conserve: hunter ? "Scout" : "Conserve",
  };
}

/**
 * A hunter's kennel is theirs, not the land's: name it after them ("Rumph Kennel" from "Mark Rumph"),
 * skipping initials and suffixes. Without a name: "My Kennel".
 */
export function personalKennel(fullName: string | null | undefined): string {
  const parts = (fullName ?? "")
    .trim()
    .split(/\s+/)
    .filter((p) => p && !/^(jr|sr|ii|iii|iv)\.?$/i.test(p));
  const last = parts.length
    ? parts[parts.length - 1].replace(/[.,]+$/, "")
    : "";
  return last && !/^[A-Za-z]$/.test(last) ? `${last} Kennel` : "My Kennel";
}
