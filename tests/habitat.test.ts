import { test } from "node:test";
import assert from "node:assert/strict";
import { burnUnits, burnedShare, plannedWork, seasonTotals, workAcres, courseAt, rotationNote } from "../lib/habitat.ts";
import type { CourseRow, HabitatWorkRow } from "../types/database.ts";

// ~1 km square near Albany, GA: about 247 acres.
const sq = (lng: number, lat: number, d = 0.01) => [[[lng, lat], [lng + d, lat], [lng + d, lat + d * 0.85], [lng, lat + d * 0.85], [lng, lat]]] as [number, number][][];
const course = (id: string, name: string, lng: number): CourseRow => ({ id, property_id: "p", name, acres: null, boundary: [{ name, rings: sq(lng, 31.5) }], created_at: "" });
const courses = [course("a", "Big Woods", -84.2), course("b", "Pond Field", -84.18), course("c", "Hickory Head", -84.16)];
const w = (o: Partial<HabitatWorkRow>): HabitatWorkRow => ({
  id: Math.random().toString(36), property_id: "p", date: "2026-02-10", season: "2025-2026", kind: "burn", status: "done",
  acres: null, area: null, lat: null, lng: null, parcel_id: null, course_id: null, notes: null, created_by: null, created_at: "", ...o,
});

test("acres come from the drawn area first, then the typed number", () => {
  assert.ok(Math.abs(workAcres({ area: courses[0].boundary, acres: 5 }) - 228) < 15);
  assert.equal(workAcres({ area: null, acres: 40 }), 40);
  assert.equal(workAcres({ area: null, acres: null }), 0);
});

test("a point inside a course outline finds that course", () => {
  assert.equal(courseAt(courses, { lat: 31.503, lng: -84.175 })?.id, "b");
  assert.equal(courseAt(courses, { lat: 30, lng: -84 }), null);
});

test("burn units: never-burned and oldest first, by link or by area", () => {
  const work = [
    w({ course_id: "a", date: "2026-02-10", season: "2025-2026" }),
    w({ lat: 31.503, lng: -84.155, date: "2024-03-01", season: "2023-2024" }), // inside Hickory Head
    w({ course_id: "a", kind: "mow", date: "2026-07-01", season: "2025-2026" }), // not a burn
    w({ course_id: "b", status: "planned", date: "2027-02-01", season: "2026-2027" }), // planned doesn't count
  ];
  const units = burnUnits(courses, work, "2026-11-29");
  assert.deepEqual(units.map((u) => [u.name, u.seasonsSince]), [["Pond Field", null], ["Hickory Head", 3], ["Big Woods", 1]]);
});

test("season totals count completed work only, newest season first", () => {
  const t = seasonTotals([w({ acres: 80 }), w({ acres: 20, kind: "mow" }), w({ acres: 50, season: "2026-2027", date: "2026-11-01" }), w({ acres: 99, status: "planned" })]);
  assert.equal(t[0].season, "2026-2027");
  assert.equal(t[1].byKind.burn?.acres, 80);
  assert.equal(t[1].byKind.mow?.count, 1);
  assert.equal(t[1].entries, 2);
});

test("burned share and rotation note", () => {
  const prop = { boundary: null };
  const r = burnedShare(prop, courses, [w({ course_id: "a", area: courses[0].boundary, season: "2025-2026" })], "2025-2026")!;
  assert.ok(Math.abs(r.share - 1 / 3) < 0.02);
  assert.match(r.note, /2–3 year/);
  assert.equal(burnedShare({ boundary: null }, [], [], "2025-2026"), null);
  assert.match(rotationNote(0), /Nothing burned/);
});

test("planned work is listed soonest first", () => {
  const p = plannedWork([w({ status: "planned", date: "2027-03-01" }), w({ status: "planned", date: "2027-01-15" }), w({})]);
  assert.deepEqual(p.map((x) => x.date), ["2027-01-15", "2027-03-01"]);
});
