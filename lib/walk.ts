// Walking a boundary with the phone: keep good GPS fixes, pick the best fix for a corner, and smooth a
// walked line into a clean outline. Points are [lat, lng] like the drawing draft.
import type { Fix } from "./gps.ts";

export type LatLng = [number, number];

const M_PER_DEG = 111_320;

/** Metres between two [lat, lng] points (equirectangular: exact enough over a few hundred metres). */
export function metres(a: LatLng, b: LatLng): number {
  const kx = Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  return Math.hypot((a[1] - b[1]) * M_PER_DEG * kx, (a[0] - b[0]) * M_PER_DEG);
}

/** While tracing: keep a fix only if it is accurate enough and you have moved since the last kept point. */
export function acceptFix(last: LatLng | null, fix: Fix, maxAccuracyM = 20, minMoveM = 3): boolean {
  if (!Number.isFinite(fix.accuracy) || fix.accuracy > maxAccuracyM) return false;
  return !last || metres(last, [fix.lat, fix.lng]) >= minMoveM;
}

/**
 * For a dropped corner: the most accurate fix from the last few seconds that was taken where you are now
 * (within `nearM` of the newest fix, so readings from before you reached the corner don't count). Ties go to
 * the newest fix.
 */
export function bestRecentFix(fixes: Fix[], now: number, windowMs = 8000, nearM = 12): Fix | null {
  const latest = fixes.reduce<Fix | null>((a, f) => (!a || f.timestamp >= a.timestamp ? f : a), null);
  if (!latest) return null;
  let best: Fix | null = null;
  for (const f of fixes) {
    if (now - f.timestamp > windowMs) continue;
    if (metres([f.lat, f.lng], [latest.lat, latest.lng]) > Math.max(nearM, latest.accuracy)) continue;
    if (!best || f.accuracy < best.accuracy || (f.accuracy === best.accuracy && f.timestamp > best.timestamp)) best = f;
  }
  return best;
}

/** Plain-words GPS quality for the walking screen. */
export function accuracyLabel(accuracyM: number | null | undefined): { text: string; good: boolean } {
  if (accuracyM == null || !Number.isFinite(accuracyM)) return { text: "Finding GPS…", good: false };
  const m = Math.round(accuracyM);
  if (m <= 8) return { text: `GPS ±${m} m · good`, good: true };
  if (m <= 20) return { text: `GPS ±${m} m · fair`, good: true };
  return { text: `GPS ±${m} m · weak, wait a moment or move into the open`, good: false };
}

/** Douglas-Peucker in metres: drop points that sit within `toleranceM` of the line between their neighbours. */
export function simplifyPath(points: LatLng[], toleranceM = 2): LatLng[] {
  if (points.length <= 3) return points.slice();
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let worst = -1;
    let worstD = 0;
    for (let i = s + 1; i < e; i++) {
      const d = distanceToSegment(points[i], points[s], points[e]);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0 && worstD > toleranceM) {
      keep[worst] = true;
      stack.push([s, worst], [worst, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const kx = Math.cos((a[0] * Math.PI) / 180) * M_PER_DEG;
  const ky = M_PER_DEG;
  const [px, py] = [(p[1] - a[1]) * kx, (p[0] - a[0]) * ky];
  const [bx, by] = [(b[1] - a[1]) * kx, (b[0] - a[0]) * ky];
  const len2 = bx * bx + by * by;
  const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

/** A walked loop ends where it started: drop trailing points within `closeM` of the start before closing it. */
export function closeLoop(points: LatLng[], closeM = 8): LatLng[] {
  const out = points.slice();
  while (out.length > 3 && metres(out[out.length - 1], out[0]) < closeM) out.pop();
  return out;
}
