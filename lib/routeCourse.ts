// Turn a walked route (Field Mode or a GPX "your route" track) into a course outline: a strip of a
// chosen width along the route (feed trails, field edges), or the area inside it when the walk came
// back around to where it started.
import type { BoundaryShape } from "../types/database.ts";
import { shapeAcres } from "./geo.ts";
import { bufferLine, closeLoop, metres, pathLength, simplifyPath, FT, type LatLng } from "./walk.ts";

type Pt = [number, number, number?]; // [lng, lat, unixSeconds]

export const STRIP_WIDTHS_FT = [100, 200, 300, 400];
/** A walk that ends within this of its start can be outlined as a loop. */
const LOOP_GAP_M = 150;

export function routeLatLngs(points: readonly Pt[]): LatLng[] {
  return points.map((p) => [p[1], p[0]] as LatLng);
}

export function isLoop(points: readonly Pt[]): boolean {
  const ll = routeLatLngs(points);
  if (ll.length < 4) return false;
  return metres(ll[0], ll[ll.length - 1]) <= LOOP_GAP_M && pathLength(ll) >= 4 * LOOP_GAP_M;
}

/** The outline and its acres. Strip acres are length × width (the outline can cross itself where the
 *  route doubled back, which would throw an area formula off). */
export function routeOutline(points: readonly Pt[], shape: "strip" | "loop", widthFt: number, name: string): { shape: BoundaryShape; acres: number } | null {
  const ll = simplifyPath(routeLatLngs(points), 4);
  if (ll.length < 2) return null;
  if (shape === "loop") {
    const ring = closeLoop(ll);
    if (ring.length < 4) return null;
    const s: BoundaryShape = { name, rings: [ring.map(([lat, lng]) => [lng, lat])] };
    return { shape: s, acres: shapeAcres(s) };
  }
  const widthM = widthFt * FT;
  const ring = bufferLine(ll, widthM);
  if (ring.length < 3) return null;
  return { shape: { name, rings: [ring.map(([lat, lng]) => [lng, lat] as [number, number])] }, acres: (pathLength(ll) * widthM) / 4046.8564224 };
}
