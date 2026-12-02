// Command center map: where testers' places are. Pure so it can be tested.
// Projection = d3's geoAlbersUsa() lower-48 conic (scale 1300, translate 487.5/305), matching the pre-projected
// state outlines in usMapShapes.ts. Alaska and Hawaii places aren't plotted (counted only).

const RAD = Math.PI / 180;
const K = 1300;
const T: [number, number] = [487.5, 305];
const N = (Math.sin(29.5 * RAD) + Math.sin(45.5 * RAD)) / 2;
const C = 1 + Math.sin(29.5 * RAD) * (2 * N - Math.sin(29.5 * RAD));
const R0 = Math.sqrt(C) / N;

function raw(lambda: number, phi: number): [number, number] {
  const r = Math.sqrt(C - 2 * N * Math.sin(phi)) / N;
  return [r * Math.sin(lambda * N), R0 - r * Math.cos(lambda * N)];
}
const CENTER = raw(-0.6 * RAD, 38.7 * RAD);

/** Lower-48 point → map x/y (975 × 610), or null outside the lower 48. */
export function albersUsa(lng: number, lat: number): [number, number] | null {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (lat < 24 || lat > 50 || lng < -125.5 || lng > -66) return null;
  let l = lng + 96;
  if (l > 180) l -= 360;
  const [x, y] = raw(l * RAD, lat * RAD);
  return [T[0] + K * (x - CENTER[0]), T[1] - K * (y - CENTER[1])];
}

export type PinKind = "property" | "public_land" | "lease" | "preserve";

export interface MapPlace {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  kind?: string | null;
  state?: string | null;
  members: number;
}

export interface Pin {
  key: string;
  x: number;
  y: number;
  /** Places in this pin (1 in the admin view; several when blurred). */
  count: number;
  kind: PinKind;
  label: string | null;
}

const kindOf = (k: string | null | undefined): PinKind =>
  k === "public_land" || k === "lease" || k === "preserve" ? k : "property";

/**
 * Pins for the map. `share` blurs locations for a public post: places are snapped to a grid of
 * `gridDeg` degrees (about 50 km at 0.5°) and merged, with no names, so no one's ground can be found.
 */
export function mapPins(
  places: MapPlace[],
  share = false,
  gridDeg = 0.5,
): { pins: Pin[]; unmapped: number } {
  let unmapped = 0;
  if (!share) {
    const pins: Pin[] = [];
    for (const p of places) {
      const xy =
        p.lat != null && p.lng != null ? albersUsa(p.lng, p.lat) : null;
      if (!xy) {
        unmapped++;
        continue;
      }
      pins.push({
        key: p.id,
        x: xy[0],
        y: xy[1],
        count: 1,
        kind: kindOf(p.kind),
        label: p.name,
      });
    }
    return { pins, unmapped };
  }
  const cells = new Map<
    string,
    { lat: number; lng: number; count: number; kinds: Map<PinKind, number> }
  >();
  for (const p of places) {
    if (p.lat == null || p.lng == null || !albersUsa(p.lng, p.lat)) {
      unmapped++;
      continue;
    }
    const la = (Math.floor(p.lat / gridDeg) + 0.5) * gridDeg;
    const ln = (Math.floor(p.lng / gridDeg) + 0.5) * gridDeg;
    const key = `${la.toFixed(2)},${ln.toFixed(2)}`;
    const c = cells.get(key) ?? {
      lat: la,
      lng: ln,
      count: 0,
      kinds: new Map(),
    };
    c.count++;
    const k = kindOf(p.kind);
    c.kinds.set(k, (c.kinds.get(k) ?? 0) + 1);
    cells.set(key, c);
  }
  const pins: Pin[] = [];
  for (const [key, c] of cells) {
    const xy = albersUsa(c.lng, c.lat);
    if (!xy) continue;
    const kind = [...c.kinds.entries()].sort((a, b) => b[1] - a[1])[0][0];
    pins.push({ key, x: xy[0], y: xy[1], count: c.count, kind, label: null });
  }
  return { pins, unmapped };
}

/** Headline numbers for the map. */
export function mapStats(places: MapPlace[], people: number) {
  const states = new Set(
    places.map((p) => p.state).filter((s): s is string => !!s),
  );
  const hunter = places.filter(
    (p) => p.kind === "public_land" || p.kind === "lease",
  ).length;
  return {
    places: places.length,
    people,
    states: states.size,
    stateList: [...states].sort(),
    hunter,
    land: places.length - hunter,
  };
}
