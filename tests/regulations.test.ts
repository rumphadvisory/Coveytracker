import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSeason, effectiveSeason, stateAt, suggestSeason } from "../lib/regulations.ts";

test("state from a property's location, including near state lines", () => {
  assert.equal(stateAt(30.836, -83.979), "GA"); // Thomasville, GA (Red Hills)
  assert.equal(stateAt(30.438, -84.281), "FL"); // Tallahassee, FL
  assert.equal(stateAt(32.03, -85.71), "AL"); // Perote, Bullock County, AL
  assert.equal(stateAt(31.578, -84.156), "GA"); // Albany, GA
  assert.equal(stateAt(32.78, -96.8), "TX"); // Dallas
  assert.equal(stateAt(33.5, -80.9), "SC");
  assert.equal(stateAt(40.7, -74.0), null); // New York: not in the quail table
});

test("season suggestions by state and type", () => {
  const ga = suggestSeason("GA", "wild", "2026-2027")!;
  assert.equal(ga.start, "2026-11-14");
  assert.equal(ga.end, "2027-02-28");
  assert.equal(ga.bag, 12);
  assert.equal(ga.status, "official");
  const al = suggestSeason("AL", "preserve", "2026-2027")!;
  assert.equal(al.start, "2026-10-01");
  assert.equal(al.end, "2027-03-31");
  assert.equal(suggestSeason("FL", "preserve", "2026-2027"), null); // no fixed preserve window on file
  assert.equal(suggestSeason("GA", "wild", "2030-2031"), null); // not published yet
  assert.equal(suggestSeason(null, "wild", "2026-2027"), null);
});

test("default season is the Saturday nearest Nov 15 through February", () => {
  assert.deepEqual(defaultSeason("2026-2027"), { start: "2026-11-14", end: "2027-02-28" }); // Nov 15 2026 is a Sunday
  assert.deepEqual(defaultSeason("2027-2028"), { start: "2027-11-13", end: "2028-02-29" }); // leap year
  assert.equal(new Date(2025, 10, 15).getDay(), 6);
  assert.equal(defaultSeason("2025-2026").start, "2025-11-15"); // Nov 15 2025 is a Saturday
});

test("effective season prefers this season's confirmed dates", () => {
  const saved = { season: "2026-2027", state: "AL", type: "preserve" as const, start: "2026-10-01", end: "2027-03-31" };
  assert.deepEqual(effectiveSeason(saved, "2026-2027", "GA"), { start: "2026-10-01", end: "2027-03-31", confirmed: true, type: "preserve", state: "AL", stale: false });
  // Last year's confirmation: suggest this year's dates for the same state and type.
  const old = { ...saved, season: "2025-2026" };
  const e = effectiveSeason(old, "2026-2027", null);
  assert.equal(e.confirmed, false);
  assert.equal(e.stale, true);
  assert.equal(e.start, "2026-10-01");
  // Nothing saved: suggest from the detected state.
  assert.equal(effectiveSeason(null, "2026-2027", "FL").end, "2027-03-07");
  // Unknown state: typical Southeast dates.
  assert.equal(effectiveSeason(null, "2026-2027", null).start, "2026-11-14");
});
