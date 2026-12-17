import { test } from "node:test";
import assert from "node:assert/strict";
import { birdBreakdown, birdColumns, birdCountsOf, legacyBirds } from "../lib/birds.ts";

test("a hunt card: 4 juveniles, 2 cocks and 2 hens, is 4 birds, not 8", () => {
  const c = { adultCocks: 0, adultHens: 0, juvCocks: 2, juvHens: 2, juvUnsexed: 0 };
  assert.deepEqual(birdBreakdown(c), { adults: 0, juveniles: 4, cocks: 2, hens: 2, unsexed: 0, total: 4 });
  assert.deepEqual(birdColumns(c), { total_birds_cocks: 0, total_birds_hens: 0, total_birds_juvenile: 4, juvenile_cocks: 2, juvenile_hens: 2 });
});

test("adults only leave the new columns out (works before the migration)", () => {
  assert.deepEqual(birdColumns({ adultCocks: 3, adultHens: 1, juvCocks: 0, juvHens: 0, juvUnsexed: 0 }), { total_birds_cocks: 3, total_birds_hens: 1, total_birds_juvenile: 0 });
});

test("unsexed juveniles and reading a saved hunt back", () => {
  const c = { adultCocks: 1, adultHens: 2, juvCocks: 1, juvHens: 0, juvUnsexed: 3 };
  const b = birdBreakdown(c);
  assert.equal(b.total, 7);
  assert.equal(b.cocks, 2);
  assert.deepEqual(birdCountsOf({ ...birdColumns(c) }), c);
  // Older hunts: juveniles with no sex recorded.
  assert.deepEqual(birdCountsOf({ total_birds_cocks: 2, total_birds_hens: 2, total_birds_juvenile: 5 }), { adultCocks: 2, adultHens: 2, juvCocks: 0, juvHens: 0, juvUnsexed: 5 });
});

test("old-screen hunts: cocks/hens were for all birds", () => {
  // Ethan's card: 4 juveniles, 2 cocks, 2 hens → all juveniles.
  const a = legacyBirds({ total_birds_cocks: 2, total_birds_hens: 2, total_birds_juvenile: 4, created_at: "2026-12-16T22:00:00Z" })!;
  assert.equal(a.sure, true);
  assert.deepEqual(a.counts, { adultCocks: 0, adultHens: 0, juvCocks: 2, juvHens: 2, juvUnsexed: 0 });
  // 7 birds, 5 juveniles: 2 adults of unknown sex → needs the hunter's split.
  const b = legacyBirds({ total_birds_cocks: 3, total_birds_hens: 4, total_birds_juvenile: 5, created_at: "2026-12-16T22:00:00Z" })!;
  assert.equal(b.sure, false);
  assert.equal(b.card.total, 7);
  // Fewer sexed than juveniles: all juveniles, some not sexed.
  assert.deepEqual(legacyBirds({ total_birds_cocks: 1, total_birds_hens: 1, total_birds_juvenile: 4 })!.counts.juvUnsexed, 2);
  // New screen, already split, or no juveniles: nothing to do.
  assert.equal(legacyBirds({ total_birds_cocks: 2, total_birds_hens: 2, total_birds_juvenile: 4, created_at: "2026-12-18T00:00:00Z" }), null);
  assert.equal(legacyBirds({ total_birds_cocks: 0, total_birds_hens: 0, total_birds_juvenile: 4, juvenile_cocks: 2, juvenile_hens: 2 }), null);
  assert.equal(legacyBirds({ total_birds_cocks: 3, total_birds_hens: 1, total_birds_juvenile: 0 }), null);
});
