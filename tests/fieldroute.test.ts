import { test } from "node:test";
import assert from "node:assert/strict";
import { ROUTE_MAX_POINTS, addRoutePoint, routeMiles } from "../lib/fieldSession.ts";

const t0 = Date.UTC(2026, 11, 18, 14, 0, 0);
const fix = (i: number, dLat = 0.0001, acc = 5) => ({ lat: 31.18 + i * dLat, lng: -84, accuracy: acc, timestamp: t0 + i * 5000 });

test("route keeps accurate fixes after moving, skips standing still and bad accuracy", () => {
  let r = addRoutePoint(undefined, fix(0));
  assert.equal(r.length, 1);
  r = addRoutePoint(r, fix(1)); // 11 m in 5 s
  assert.equal(r.length, 2);
  const same = addRoutePoint(r, { ...fix(2), lat: r[1][1] }); // didn't move
  assert.equal(same, r);
  assert.equal(addRoutePoint(r, fix(2, 0.0001, 60)), r); // 60 m accuracy
  assert.equal(addRoutePoint(r, { ...fix(2), timestamp: t0 + 6000 }), r); // 1 s later
});

test("route miles and the point cap", () => {
  let r: [number, number, number][] = [];
  for (let i = 0; i < 160; i++) r = addRoutePoint(r, fix(i, 0.0001));
  // 159 steps × ~11.1 m ≈ 1.1 mi
  assert.ok(Math.abs(routeMiles(r) - 1.1) < 0.05, String(routeMiles(r)));
  let big: [number, number, number][] = [];
  for (let i = 0; i < ROUTE_MAX_POINTS + 5; i++) big = addRoutePoint(big, fix(i, 0.0001));
  assert.ok(big.length <= ROUTE_MAX_POINTS);
  assert.equal(big[big.length - 1][2], Math.round((t0 + (ROUTE_MAX_POINTS + 4) * 5000) / 1000));
});
