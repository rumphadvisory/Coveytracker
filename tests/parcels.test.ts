import { test } from "node:test";
import assert from "node:assert/strict";
import { farmParcels, onParcel, parcelAt, withParcelIds } from "../lib/parcels.ts";
import type { BoundaryShape, CourseRow } from "../types/database.ts";

const sq = (x: number, y: number, d = 0.01): [number, number][] => [[x, y], [x + d, y], [x + d, y + d], [x, y + d]];
const farm: BoundaryShape[] = [
  { id: "cabin", name: "Cabin Property", status: "active", rings: [sq(-85.7, 32.0, 0.02)] },
  { id: "sand", name: "Sand Road", status: "active", rings: [sq(-85.6, 32.0, 0.02)] },
  { name: "Peach Place", status: "development", rings: [] }, // named, not outlined; no id yet
];
const course = (id: string, o: Partial<CourseRow>) => ({ id, property_id: "f", name: id, acres: null, boundary: null, created_at: "", ...o }) as CourseRow;

test("courses land on parcels by link or by where they're drawn", () => {
  const courses = [
    course("North", { boundary: [{ name: "N", rings: [sq(-85.695, 32.005, 0.005)] }] }), // inside Cabin
    course("Creek", { parcel_id: "sand" }), // linked, not drawn
    course("Orchard", { parcel_id: "Peach Place" }), // linked by name (older parcel)
    course("Stray", {}),
  ];
  const { parcels, unassigned } = farmParcels(farm, courses);
  assert.deepEqual(parcels.map((p) => [p.key, p.courses.map((c) => c.id)]), [
    ["cabin", ["North"]],
    ["sand", ["Creek"]],
    ["Peach Place", ["Orchard"]],
  ]);
  assert.deepEqual(unassigned.map((c) => c.id), ["Stray"]);
  assert.equal(parcels[2].hasOutline, false);
  assert.equal(parcels[2].status, "development");
  assert.ok(parcels[0].acres > 400 && parcels[0].acres < 1300);
});

test("which parcel you're standing on", () => {
  const { parcels } = farmParcels(farm, []);
  assert.equal(parcelAt(parcels, 32.01, -85.69)?.name, "Cabin Property");
  assert.equal(parcelAt(parcels, 32.01, -85.59)?.name, "Sand Road");
  assert.equal(parcelAt(parcels, 33, -85), undefined);
  assert.equal(onParcel(parcels[2], 32.01, -85.69), false); // not outlined: never "on" it
});

test("ids are added without changing existing ones, and old keys map to new ids", () => {
  let n = 0;
  const { boundary, renamed } = withParcelIds(farm, () => `new${++n}`);
  assert.deepEqual(boundary.map((b) => b.id), ["cabin", "sand", "new1"]);
  assert.deepEqual(renamed, { "Peach Place": "new1" });
});
