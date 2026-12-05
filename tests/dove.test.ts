import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bagNote,
  doveTotals,
  fieldStats,
  liveHours,
  prepTimeline,
  shellsPerBird,
  tap,
  undo,
  type LiveShoot,
} from "../lib/dove.ts";

const s = (
  field: string | null,
  guns: number,
  birds: number,
  shells: number | null,
  date = "2026-12-05",
) => ({
  date,
  field,
  guns,
  birds,
  shells,
  my_birds: null,
  my_shells: null,
  hours: 3,
});

test("doveTotals", () => {
  const t = doveTotals([
    s("Sunflower", 4, 40, 120),
    s("Millet", 2, 10, null),
    { ...s(null, 1, 8, 20), my_birds: 8, my_shells: 20 },
  ]);
  assert.equal(t.shoots, 3);
  assert.equal(t.birds, 58);
  assert.equal(t.gunDays, 7);
  assert.equal(t.birdsPerGun, 8.3);
  assert.equal(t.shellsPerBird, 2.9); // 140 shells / 48 birds where counted
  assert.equal(t.myBirds, 8);
  assert.equal(doveTotals([]).birdsPerGun, null);
});

test("fieldStats ranks fields by birds per gun", () => {
  const f = fieldStats([
    s("Millet", 2, 10, null, "2026-09-01"),
    s("Sunflower", 4, 40, 120, "2026-09-05"),
    s("Sunflower", 2, 6, 30, "2026-12-05"),
    s("", 1, 3, null),
  ]);
  assert.equal(f[0].field, "Sunflower"); // 46 birds / 6 guns
  assert.equal(f[0].birdsPerGun, 7.7);
  assert.equal(f[0].last, "2026-12-05");
  assert.equal(f[1].field, "Millet");
  assert.ok(f.some((x) => x.field === "No field named"));
});

test("live counter taps and undo", () => {
  let l: LiveShoot = {
    propertyId: "p",
    startedAt: "",
    field: "",
    courseId: null,
    parcelId: null,
    lat: null,
    lng: null,
    guns: 1,
    hits: 0,
    misses: 0,
    log: [],
  };
  l = tap(tap(tap(l, "miss"), "hit"), "miss");
  assert.deepEqual([l.hits, l.misses], [1, 2]);
  l = undo(l);
  assert.deepEqual([l.hits, l.misses, l.log.length], [1, 1, 2]);
  assert.equal(shellsPerBird(4, 10), 2.5);
  assert.equal(shellsPerBird(0, 3), null);
  assert.equal(bagNote(15).full, true);
  assert.equal(bagNote(7).text, "7 of 15");
  assert.equal(
    liveHours(new Date(Date.now() - 100 * 60_000).toISOString()),
    1.75,
  );
});

test("prepTimeline dates count back from the opener", () => {
  const p = prepTimeline("2027-09-04");
  assert.equal(p[0].date, "2027-05-17");
  assert.equal(p[p.length - 1].date, "2027-09-04");
  assert.equal(prepTimeline()[0].date, undefined);
});
