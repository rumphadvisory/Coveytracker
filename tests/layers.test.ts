import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LAYERS, inRange, parseLayers, rangeFor, seasonRange } from "../lib/layers.ts";

test("saved layer choices fall back to defaults when missing or broken", () => {
  assert.deepEqual(parseLayers(null), DEFAULT_LAYERS);
  assert.deepEqual(parseLayers("not json"), DEFAULT_LAYERS);
  const v = parseLayers(JSON.stringify({ routes: true, coveys: false, bogus: true, work: "yes" }));
  assert.equal(v.routes, true);
  assert.equal(v.coveys, false);
  assert.equal(v.work, DEFAULT_LAYERS.work, "non-boolean ignored");
  assert.ok(!("bogus" in v));
});

test("time ranges", () => {
  assert.deepEqual(seasonRange("2026-2027"), { from: "2026-08-01", to: "2027-07-31" });
  assert.deepEqual(rangeFor("season", "2026-11-30"), { from: "2026-08-01", to: "2027-07-31" });
  assert.deepEqual(rangeFor("lastSeason", "2026-11-30"), { from: "2025-08-01", to: "2026-07-31" });
  assert.deepEqual(rangeFor("last30", "2026-11-30"), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(rangeFor("season", "2027-02-10"), { from: "2026-08-01", to: "2027-07-31" }, "February is still the 2026-2027 season");
  assert.deepEqual(rangeFor("all", "2026-11-30"), { from: null, to: null });
  assert.deepEqual(rangeFor("custom", "2026-11-30", { from: "2026-11-01", to: null }), { from: "2026-11-01", to: null });
});

test("inRange checks dates and open ends", () => {
  const r = { from: "2026-11-01", to: "2026-11-30" };
  assert.ok(inRange("2026-11-15", r));
  assert.ok(!inRange("2026-10-31", r));
  assert.ok(inRange("2026-11-30", r));
  assert.ok(inRange("2026-01-01", { from: null, to: null }));
  assert.ok(!inRange(null, r));
  assert.ok(inRange("2026-11-15T15:00:00Z", r));
});
