import { test } from "node:test";
import assert from "node:assert/strict";
import { albersUsa, mapPins, mapStats } from "../lib/usMap.ts";
import { ALBERS_REFERENCE, US_STATE_PATHS } from "../lib/usMapShapes.ts";

test("projection matches d3 geoAlbersUsa in the lower 48", () => {
  for (const [lng, lat, x, y] of ALBERS_REFERENCE) {
    const p = albersUsa(lng, lat)!;
    assert.ok(Math.abs(p[0] - x) < 0.05 && Math.abs(p[1] - y) < 0.05, `${lng},${lat} → ${p} vs ${x},${y}`);
  }
  assert.equal(albersUsa(-150, 61), null); // Alaska: counted, not plotted
  assert.ok(Object.keys(US_STATE_PATHS).length >= 50);
});

test("share view blurs places to a grid with no names", () => {
  const places = [
    { id: "a", name: "Pine Hill Plantation", lat: 31.18, lng: -84.02, kind: "property", state: "GA", members: 3 },
    { id: "b", name: "Sand Road Farm", lat: 31.31, lng: -84.21, kind: "property", state: "GA", members: 1 },
    { id: "c", name: "Pine Ridge WMA", lat: 35.5, lng: -97.5, kind: "public_land", state: "OK", members: 1 },
    { id: "d", name: "No location", lat: null, lng: null, kind: "lease", state: null, members: 1 },
  ];
  const admin = mapPins(places);
  assert.equal(admin.pins.length, 3);
  assert.equal(admin.unmapped, 1);
  assert.equal(admin.pins[0].label, "Pine Hill Plantation");
  const share = mapPins(places, true);
  assert.equal(share.pins.length, 2); // the two Georgia places share a cell
  assert.ok(share.pins.every((p) => p.label === null));
  assert.equal(share.pins.find((p) => p.count === 2)?.kind, "property");
  const exact = albersUsa(-84.02, 31.18)!;
  const blurred = share.pins.find((p) => p.count === 2)!;
  assert.ok(Math.hypot(blurred.x - exact[0], blurred.y - exact[1]) > 1); // not the exact spot
  const s = mapStats(places, 6);
  assert.deepEqual([s.places, s.people, s.states, s.hunter, s.land], [4, 6, 2, 2, 2]);
});
