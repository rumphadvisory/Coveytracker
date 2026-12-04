import { test } from "node:test";
import assert from "node:assert/strict";
import { offerProgress, offerQualified } from "../lib/betaOffer.ts";

const mondays = (start: string, n: number, step = 1) =>
  [...Array(n)].map((_, i) => {
    const d = new Date(`${start}T12:00:00`);
    d.setDate(d.getDate() + i * 7 * step);
    return d.toISOString().slice(0, 10);
  });

test("weekly for two months qualifies", () => {
  const p = offerProgress(mondays("2026-12-07", 8), "2027-02-01");
  assert.equal(p.best, 8);
  assert.equal(p.activityMet, true);
});

test("every other week for two months qualifies", () => {
  const p = offerProgress(mondays("2026-12-07", 5, 2), "2027-02-01"); // weeks 1,3,5,7,9 → spans 9 weeks
  assert.equal(p.best, 9);
  assert.equal(p.activityMet, true);
});

test("a three-week gap starts the count over", () => {
  const dates = [...mondays("2026-12-07", 4), ...mondays("2027-01-25", 3)]; // 4 weeks, gap, 3 weeks
  const p = offerProgress(dates, "2027-02-10");
  assert.equal(p.best, 4);
  assert.equal(p.activityMet, false);
  assert.equal(p.current, 3);
});

test("progress lapses after two empty weeks; setup is still required", () => {
  const p = offerProgress(mondays("2026-12-07", 3), "2027-01-11");
  assert.equal(p.current, 0);
  assert.equal(p.best, 3);
  const met = offerProgress(mondays("2026-12-07", 8), "2027-02-01");
  assert.equal(offerQualified(false, met), false);
  assert.equal(offerQualified(true, met), true);
  assert.equal(offerProgress([], "2027-01-01").best, 0);
});
