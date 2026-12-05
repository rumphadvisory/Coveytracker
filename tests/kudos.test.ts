import { test } from "node:test";
import assert from "node:assert/strict";
import { kudosFor, type KudosHistory } from "../lib/kudos.ts";

const empty = (): KudosHistory => ({ hunts: [], marks: [], counts: [], work: [], dove: [] });
const TODAY = "2026-12-05"; // a Saturday; week starts Mon 2026-11-30
const job = (id: string, date: string, acres: number, kind = "disc", status = "done") => ({ id, kind: kind as never, status, date, season: "2026-2027", acres });

test("first habitat job of a kind is a milestone", () => {
  const k = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n", TODAY, 0.8, "burn") }], empty(), TODAY)!;
  assert.equal(k.fact, "Prescribed fire recorded · 0.8 ac");
  assert.match(k.line, /first burn/);
  assert.equal(k.milestone, true);
});

test("second week in a row: steady line plus season context, once per week", () => {
  const h = empty();
  h.work.push(job("a", "2026-11-25", 2), job("b", "2026-11-18", 3.6, "mow"));
  const k = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n", TODAY, 0.8) }], h, TODAY)!;
  assert.equal(k.line, "3 weeks of steady records. 6.4 ac of habitat work this season across 3 jobs.");
  assert.equal(k.milestone, false);
  // Already logged this week: no week line again.
  h.work.push(job("c", "2026-12-01", 1));
  const k2 = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n2", TODAY, 0.6) }], h, TODAY)!;
  assert.equal(k2.line, "7.2 ac of habitat work this season across 4 jobs.");
});

test("week milestones and round numbers outrank context", () => {
  const h = empty();
  for (const d of ["2026-11-09", "2026-11-16", "2026-11-23"]) h.work.push(job(d, d, 2));
  const k = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n", TODAY, 1) }], h, TODAY)!;
  assert.match(k.line, /^Four weeks of steady records/);
  assert.equal(k.milestone, true);
  const h2 = empty();
  h2.work.push(job("x", "2026-12-01", 9.5));
  const k2 = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n", TODAY, 1) }], h2, TODAY)!;
  assert.equal(k2.line, "Past 10 acres of habitat work this season.");
});

test("a logged hunt speaks to the hunt, not its dog runs", () => {
  const h = empty();
  h.hunts.push({ id: "h1", date: "2026-11-20", season: "2026-2027", course_id: "c1", coveys_pointed: 4, coveys_flushed_wild: 1 });
  const k = kudosFor(
    [
      { kind: "insert", table: "hunts", row: { id: "h2", date: TODAY, season: "2026-2027", course_id: "c1", coveys_pointed: 5, coveys_flushed_wild: 1 } },
      { kind: "insert", table: "dog_runs", row: { id: "r1", hunt_id: "h2" } },
    ],
    h,
    TODAY,
    () => "Big Woods",
  )!;
  assert.equal(k.fact, "Hunt logged · 6 coveys");
  assert.equal(k.line, "2 weeks of steady records. Hunt 2 this season, 11 coveys found so far · 2nd on Big Woods.");
});

test("pending copies of the saved row are not double counted", () => {
  const h = empty();
  const row = { id: "m1", type: "covey", timestamp: `${TODAY}T15:00:00Z`, season: "2026-2027", course_id: null };
  h.marks.push(row); // already merged in as a pending row
  const k = kudosFor([{ kind: "insert", table: "gps_marks", row }], h, TODAY)!;
  assert.match(k.line, /first covey/);
});

test("10th covey this season; sightings; nothing for runs alone", () => {
  const h = empty();
  for (let i = 0; i < 9; i++) h.marks.push({ id: `m${i}`, type: "covey", timestamp: `${TODAY}T1${i}:00:00Z`, season: "2026-2027" });
  const k = kudosFor([{ kind: "insert", table: "gps_marks", row: { id: "n", type: "covey", timestamp: `${TODAY}T20:00:00Z`, season: "2026-2027" } }], h, TODAY)!;
  assert.equal(k.line, "Your 10th covey on the map this season.");
  const s = kudosFor([{ kind: "insert", table: "gps_marks", row: { id: "s", type: "sighting", species: "woodcock", timestamp: `${TODAY}T20:00:00Z`, season: "2026-2027" } }], h, TODAY)!;
  assert.equal(s.fact, "Woodcock recorded");
  assert.match(s.line, /first woodcock/);
  assert.equal(kudosFor([{ kind: "insert", table: "dog_runs", row: { id: "r" } }], h, TODAY), null);
});

test("planned work and mark done", () => {
  const h = empty();
  h.work.push(job("p", "2027-02-10", 40, "burn", "planned"));
  const k = kudosFor([{ kind: "insert", table: "habitat_work", row: job("n", "2027-03-01", 20, "burn", "planned") }], h, TODAY)!;
  assert.equal(k.fact, "Prescribed fire planned · 20 ac");
  assert.equal(k.line, "2 jobs in the plan. Each one counts toward your record when it's done.");
  const d = kudosFor([{ kind: "update", table: "habitat_work", ids: ["p"], values: { status: "done", date: TODAY, season: "2026-2027" } }], h, TODAY)!;
  assert.equal(d.fact, "Prescribed fire marked done");
  assert.equal(d.line, "Past 25 acres of habitat work this season.");
});

test("no exclamation points anywhere", () => {
  const k = kudosFor([{ kind: "insert", table: "dove_shoots", row: { id: "d", date: TODAY, season: "2026-2027", birds: 31 } }], empty(), TODAY)!;
  assert.ok(!/!/.test(k.fact + k.line));
});
