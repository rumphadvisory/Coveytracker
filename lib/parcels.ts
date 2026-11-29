// Farm → parcels → courses. A property (the farm) keeps its parcels in properties.boundary as named
// outlines with an id and status; a course belongs to a parcel by courses.parcel_id or, failing
// that, by where its outline sits. Pure functions so they can be tested.
import { containsPoint, shapeAcres, shapesBounds, boundsCenter } from "./geo.ts";
import type { BoundaryShape, CourseRow, ParcelStatus } from "../types/database";

export const PARCEL_STATUS: Record<ParcelStatus, { label: string; color: string; icon: string }> = {
  active: { label: "Active", color: "#7ee8a1", icon: "check_circle" },
  development: { label: "Under development", color: "#ffd166", icon: "construction" },
  not_hunted: { label: "Not hunted", color: "#cfcfcf", icon: "block" },
};

export interface Parcel {
  /** Stable id (or the name, for parcels saved before ids existed). */
  key: string;
  index: number;
  name: string;
  status: ParcelStatus;
  shape: BoundaryShape;
  acres: number;
  hasOutline: boolean;
  courses: CourseRow[];
}

export const parcelKey = (shape: BoundaryShape, index: number) => shape.id ?? (shape.name || `Parcel ${index + 1}`);

/** A course's representative point: the middle of its outline. */
function courseCenter(c: CourseRow): { lat: number; lng: number } | null {
  const b = shapesBounds(c.boundary);
  return b ? boundsCenter(b) : null;
}

/** The farm's parcels with their courses; courses with no parcel are returned separately. */
export function farmParcels(boundary: BoundaryShape[] | null | undefined, courses: CourseRow[]): { parcels: Parcel[]; unassigned: CourseRow[] } {
  const shapes = boundary ?? [];
  const parcels: Parcel[] = shapes.map((shape, index) => ({
    key: parcelKey(shape, index),
    index,
    name: shape.name || `Parcel ${index + 1}`,
    status: shape.status ?? "active",
    shape,
    acres: shapeAcres(shape),
    hasOutline: !!shape.rings?.[0]?.length,
    courses: [],
  }));
  const unassigned: CourseRow[] = [];
  for (const c of courses) {
    let p = c.parcel_id ? parcels.find((x) => x.key === c.parcel_id || x.shape.id === c.parcel_id || x.name === c.parcel_id) : undefined;
    if (!p) {
      const ctr = courseCenter(c);
      if (ctr) p = parcels.find((x) => x.hasOutline && containsPoint([x.shape], ctr.lat, ctr.lng));
    }
    if (p) p.courses.push(c);
    else unassigned.push(c);
  }
  return { parcels, unassigned };
}

/** The parcel a point is in, if any. */
export function parcelAt(parcels: Parcel[], lat: number, lng: number): Parcel | undefined {
  return parcels.find((p) => p.hasOutline && containsPoint([p.shape], lat, lng));
}

/** Give every parcel a stable id (for saving), keeping existing ids. */
export function withParcelIds(boundary: BoundaryShape[], makeId: () => string): { boundary: BoundaryShape[]; renamed: Record<string, string> } {
  const renamed: Record<string, string> = {};
  const out = boundary.map((s, i) => {
    if (s.id) return s;
    const id = makeId();
    renamed[parcelKey(s, i)] = id;
    return { ...s, id };
  });
  return { boundary: out, renamed };
}

/** Is a point (mark, count) on this parcel? Marks and hunts are tied to parcels by place or course. */
export function onParcel(p: Parcel, lat: number, lng: number): boolean {
  return p.hasOutline && containsPoint([p.shape], lat, lng);
}
