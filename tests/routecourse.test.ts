import { test } from "node:test";
import assert from "node:assert/strict";
import { isLoop, routeOutline } from "../lib/routeCourse.ts";

// ~1 km straight walk north, then a square loop of ~400 m sides.
const line: [number, number, number][] = Array.from({ length: 50 }, (_, i) => [-84.2, 30.5 + i * 0.0002, i * 10]);
const sq = (k: number): [number, number, number] => {
  const s = 0.004; // ≈ 400 m
  const pts: [number, number][] = [[0, 0], [s, 0], [s, s], [0, s], [0, 0]];
  const seg = Math.floor(k / 10);
  const f = (k % 10) / 10;
  const a = pts[Math.min(seg, 3)];
  const b = pts[Math.min(seg + 1, 4)];
  return [-84.2 + a[0] + (b[0] - a[0]) * f, 30.5 + a[1] + (b[1] - a[1]) * f, k * 10];
};
const loop = [...Array.from({ length: 40 }, (_, k) => sq(k)), [-84.2, 30.5, 400] as [number, number, number]];

test("strip along a straight route: acres = length × width", () => {
  const o = routeOutline(line, "strip", 200, "Feed trail")!;
  // 49 × 0.0002° ≈ 1090 m × 61 m ≈ 16.4 ac
  assert.ok(o.acres > 15 && o.acres < 18, String(o.acres));
  assert.equal(o.shape.name, "Feed trail");
  assert.ok(o.shape.rings[0].length >= 4);
});

test("loops are recognised and outlined by their inside", () => {
  assert.equal(isLoop(line), false);
  assert.equal(isLoop(loop), true);
  const o = routeOutline(loop, "loop", 200, "Square")!;
  // ≈ 385 m × 445 m ≈ 42 ac
  assert.ok(o.acres > 35 && o.acres < 50, String(o.acres));
});

test("too short to outline", () => {
  assert.equal(routeOutline([[-84.2, 30.5, 0]], "strip", 200, "x"), null);
});
