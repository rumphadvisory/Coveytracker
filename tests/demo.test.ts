import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDemo } from "../lib/demoData.ts";
import { buildReport } from "../lib/report.ts";

// The public tour and the ad kit use the same sample numbers: keep the screens agreeing.
test("demo: every hunt this season is on or before 'today', so report and harvest agree", () => {
  const d = buildDemo();
  assert.equal(d.today.slice(5), "01-23");
  const season = d.hunts.filter((h) => h.season === d.season);
  assert.equal(season.length, 16);
  assert.ok(season.every((h) => h.date <= d.today));
  const bag = season.reduce((a, h) => a + (h.total_birds_cocks ?? 0) + (h.total_birds_hens ?? 0) + (h.total_birds_juvenile ?? 0), 0);
  assert.equal(bag, 63);
  const r = buildReport({ period: "season", today: d.today, hunts: d.hunts, counts: d.counts, marks: d.marks, courses: d.courses, dogs: d.dogs, seasonEnd: `${d.today.slice(0, 4)}-02-28` });
  const bagged = r.kpis.find((k) => k.label === "Birds bagged")!;
  assert.equal(bagged.value, 63);
  assert.equal(bagged.prior, 67);
  assert.equal(r.harvest?.harvested, 82);
  assert.equal(r.harvest?.remaining, 114);
  assert.equal(Math.round((r.harvest?.used ?? 0) * 100), 42);
});

test("demo forecast: late January, Sunday the one excellent morning, the rain day poor", () => {
  const d = buildDemo();
  assert.deepEqual(
    d.forecast.slice(0, 4).map((f) => [f.high, f.low, f.scent.rating, f.rainChance]),
    [[58, 38, "Good", 10], [55, 35, "Excellent", 5], [52, 41, "Poor", 80], [61, 42, "Fair", 10]],
  );
  assert.equal(d.forecast.filter((f) => f.scent.rating === "Excellent").length, 1);
});

test("demo: Sunday is the one best morning (outlined, and named on Home)", async () => {
  const { bestMornings } = await import("../lib/weather.ts");
  const d = buildDemo();
  const best = bestMornings(d.forecast, 1);
  assert.equal(best.length, 1);
  assert.equal(best[0].date, d.forecast[1].date);
  assert.equal(new Date(`${best[0].date}T12:00:00`).getDay(), 0); // Sunday
});
