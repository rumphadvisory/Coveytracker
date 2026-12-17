// Active Field Mode session, persisted in localStorage so a reload, a dead
// screen or a dropped tab doesn't lose an in-progress hunt. Marks themselves
// are written to Supabase immediately on tap; this only tracks which ones
// belong to the session.

export interface SessionMark {
  id: string;
  type: "covey" | "contact" | "sighting";
  dogId: string | null;
  /** Sightings: species id (lib/species.ts), how (flushed/seen/heard) and how many. */
  species?: string;
  how?: string;
  count?: number | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  timestamp: string;
}

export interface FieldSession {
  propertyId: string;
  courseId: string;
  startedAt: string;
  endedAt?: string;
  season: string;
  weather?: { weather: string; temperature: string; wind: string; barometric_pressure: string };
  marks: SessionMark[];
  /** The route walked, recorded while Field Mode is open: [lng, lat, unixSeconds] (like dog_tracks.points). */
  route?: [number, number, number][];
}

const key = (propertyId: string) => `ct:field:${propertyId}`;

export function loadSession(propertyId: string): FieldSession | null {
  try {
    const raw = localStorage.getItem(key(propertyId));
    return raw ? (JSON.parse(raw) as FieldSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: FieldSession) {
  try {
    localStorage.setItem(key(s.propertyId), JSON.stringify(s));
  } catch {}
}

export function clearSession(propertyId: string) {
  try {
    localStorage.removeItem(key(propertyId));
  } catch {}
}

/** Elapsed hours rounded to the nearest quarter hour (min 0.25). */
export function sessionHours(s: FieldSession): number {
  const end = s.endedAt ? new Date(s.endedAt).getTime() : Date.now();
  const h = (end - new Date(s.startedAt).getTime()) / 3_600_000;
  return Math.max(0.25, Math.round(h * 4) / 4);
}

export function contactsByDog(s: FieldSession): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of s.marks) if (m.type === "contact" && m.dogId) out[m.dogId] = (out[m.dogId] ?? 0) + 1;
  return out;
}

// ---- Route recording ---------------------------------------------------------------------------
// Field Mode keeps the GPS on, so the hunter's route comes along for free. A fix is kept when it's
// accurate enough and the hunter has moved, so standing on a point doesn't pile up points.
export const ROUTE_MAX_ACCURACY_M = 30;
export const ROUTE_MIN_SECONDS = 4;
export const ROUTE_MIN_METERS = 5;
export const ROUTE_MAX_POINTS = 3000;

type RoutePoint = [number, number, number];

function meters(a: RoutePoint, b: RoutePoint): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The route with this fix added, or the same array when the fix isn't worth keeping. */
export function addRoutePoint(
  route: RoutePoint[] | undefined,
  fix: { lat: number; lng: number; accuracy: number | null; timestamp: number },
): RoutePoint[] {
  const r = route ?? [];
  if (fix.accuracy != null && fix.accuracy > ROUTE_MAX_ACCURACY_M) return r;
  const p: RoutePoint = [+fix.lng.toFixed(6), +fix.lat.toFixed(6), Math.round(fix.timestamp / 1000)];
  const last = r[r.length - 1];
  if (last && (p[2] - last[2] < ROUTE_MIN_SECONDS || meters(last, p) < ROUTE_MIN_METERS)) return r;
  const next = [...r, p];
  // Over the cap: drop every other point of the older half (the ends and recent detail stay).
  if (next.length > ROUTE_MAX_POINTS) {
    const half = Math.floor(next.length / 2);
    return [...next.slice(0, half).filter((_, i) => i % 2 === 0), ...next.slice(half)];
  }
  return next;
}

/** Distance walked along the route, in miles (GPS jumps faster than 18 m/s skipped). */
export function routeMiles(route: RoutePoint[] | undefined): number {
  const r = route ?? [];
  let m = 0;
  for (let i = 1; i < r.length; i++) {
    const d = meters(r[i - 1], r[i]);
    const dt = r[i][2] - r[i - 1][2];
    if (dt > 0 && d / dt <= 18) m += d;
  }
  return m / 1609.344;
}
