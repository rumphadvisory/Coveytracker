import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptFix, accuracyLabel, bestRecentFix, bufferLine, closeLoop, metres, pathLength, simplifyPath } from "../lib/walk.ts";
import { totalAcres } from "../lib/geo.ts";

const fix = (lat: number, lng: number, accuracy: number, timestamp = 0) => ({ lat, lng, accuracy, timestamp });

test("metres is close to real distance", () => {
  const d = metres([31.95, -85.7], [31.951, -85.7]); // 0.001° latitude ≈ 111 m
  assert.ok(Math.abs(d - 111.3) < 0.5);
});

test("tracing keeps accurate fixes after real movement only", () => {
  assert.equal(acceptFix(null, fix(31.95, -85.7, 6)), true);
  assert.equal(acceptFix(null, fix(31.95, -85.7, 35)), false, "too inaccurate");
  assert.equal(acceptFix([31.95, -85.7], fix(31.95001, -85.7, 5)), false, "about 1 m: standing still");
  assert.equal(acceptFix([31.95, -85.7], fix(31.95005, -85.7, 5)), true, "about 5.6 m: moved");
});

test("a dropped corner uses the best recent fix taken where you are standing", () => {
  const here = [31.95, -85.7] as const;
  const fixes = [
    fix(31.9497, -85.7, 2, 6000), // 33 m back along the walk: before reaching the corner
    fix(here[0], here[1] + 0.00002, 9, 8000),
    fix(here[0], here[1], 4, 9000),
    fix(here[0] + 0.00001, here[1], 4, 9500), // same accuracy, newer: wins the tie
    fix(here[0], here[1], 1, 100), // too old
  ];
  assert.deepEqual(bestRecentFix(fixes, 10_000), fixes[3]);
  assert.equal(bestRecentFix([], 10_000), null);
  // Walking corner to corner with equally good fixes: each corner is where you stand, not the first corner.
  const walk = [fix(31.945, -85.705, 4, 1000), fix(31.945, -85.703, 4, 2200), fix(31.947, -85.703, 4, 3400)];
  assert.deepEqual(bestRecentFix(walk, 3500), walk[2]);
});

test("simplifying a walked straight edge keeps the corners", () => {
  // Walk north 100 m with ±0.5 m wobble, then east 100 m.
  const pts: [number, number][] = [];
  for (let i = 0; i <= 20; i++) pts.push([31.95 + i * 0.000045, -85.7 + (i % 2 ? 0.000005 : 0)]);
  for (let i = 1; i <= 20; i++) pts.push([31.95 + 20 * 0.000045, -85.7 + i * 0.000053]);
  const s = simplifyPath(pts, 2);
  assert.equal(s.length, 3, "start, corner, end");
  assert.deepEqual(s[0], pts[0]);
  assert.deepEqual(s[2], pts[pts.length - 1]);
});

test("closing a loop drops the overlap back at the start", () => {
  const loop: [number, number][] = [[0, 0], [0, 0.001], [0.001, 0.001], [0.001, 0], [0.00003, 0.00001]];
  assert.equal(closeLoop(loop).length, 4);
});

test("accuracy labels in plain words", () => {
  assert.equal(accuracyLabel(4).good, true);
  assert.match(accuracyLabel(40).text, /weak/);
  assert.match(accuracyLabel(null).text, /Finding/);
});

const strip = (ring: [number, number][]) => [{ name: "s", rings: [ring.map(([lat, lng]) => [lng, lat] as [number, number])] }];

test("a walked strip becomes length × width", () => {
  // About 400 m due north, 6.1 m (20 ft) wide ≈ 2440 m² ≈ 0.60 acres.
  const line: [number, number][] = [[31.95, -85.7], [31.952, -85.7], [31.9536, -85.7]];
  assert.ok(Math.abs(pathLength(line) - 400.7) < 1);
  const ring = bufferLine(line, 6.096);
  assert.equal(ring.length, 6);
  const acres = totalAcres(strip(ring));
  assert.ok(Math.abs(acres - 0.6) < 0.02, `got ${acres}`);
});

test("a bent strip keeps its width around the corner", () => {
  // 200 m north, then 200 m east, 10 m wide ≈ 4000 m² (≈ 0.99 acres).
  const line: [number, number][] = [[31.95, -85.7], [31.951797, -85.7], [31.951797, -85.697885]];
  const acres = totalAcres(strip(bufferLine(line, 10)));
  assert.ok(Math.abs(acres - 0.99) < 0.03, `got ${acres}`);
});

test("a strip needs two points and a width", () => {
  assert.deepEqual(bufferLine([[31.95, -85.7]], 6), []);
  assert.deepEqual(bufferLine([[31.95, -85.7], [31.951, -85.7]], 0), []);
});
