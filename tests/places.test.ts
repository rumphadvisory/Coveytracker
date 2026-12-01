import { test } from "node:test";
import assert from "node:assert/strict";
import { LAND_ONLY_PAGES, isHunterPlace, placeKind, placeWords } from "../lib/places.ts";
import { bagLimit, bagStatus } from "../lib/bag.ts";
import { SECTIONS, sectionItems, sectionLabel } from "../lib/nav.ts";
import { LAND_ACTIONS } from "../lib/home.ts";
import { setupSteps } from "../lib/setup.ts";
import { stepDone, type Tester } from "../lib/coaching.ts";

test("place kinds default to property", () => {
  assert.equal(placeKind(null), "property");
  assert.equal(placeKind({ kind: null }), "property");
  assert.equal(placeKind({ kind: "nonsense" }), "property");
  assert.equal(placeKind({ kind: "public_land" }), "public_land");
  assert.equal(isHunterPlace({ kind: "public_land" }), true);
  assert.equal(isHunterPlace({ kind: "lease" }), true);
  assert.equal(isHunterPlace({ kind: "preserve" }), false);
  assert.equal(isHunterPlace({}), false);
  assert.equal(placeWords({ kind: "lease" }).Team, "Hunting group");
  assert.equal(placeWords({}).Team, "Team");
});

test("hunter nav drops land-management pages and relabels", () => {
  const sec = (k: string) => SECTIONS.find((s) => s.key === k)!;
  for (const key of ["conserve", "season"]) {
    const land = sectionItems(sec(key), false).map((i) => i.href);
    const hunt = sectionItems(sec(key), false, true).map((i) => i.href);
    for (const p of LAND_ONLY_PAGES) assert.ok(!hunt.includes(p), `${p} hidden in ${key}`);
    assert.ok(hunt.length <= land.length);
  }
  assert.ok(sectionItems(sec("conserve"), false).some((i) => i.href === "/habitat"));
  assert.equal(sectionLabel(sec("conserve"), true), "Scout");
});

test("bag limit comes from the place's state and season", () => {
  // Central Georgia; wild season saved explicitly.
  const p = { lat: 32.5, lng: -83.6, hunting_season: null };
  const b = bagLimit(p, "2026-12-15");
  assert.ok(b, "Georgia has a bag limit");
  assert.equal(b!.state, "GA");
  assert.ok(b!.limit > 0);
  assert.equal(bagLimit({ lat: null, lng: null }, "2026-12-15"), null);
  const pres = bagLimit({ lat: 32.5, lng: -83.6, hunting_season: { season: "2026-2027", state: "GA", type: "preserve", start: "2026-10-01", end: "2027-03-31" } }, "2026-12-15");
  assert.equal(pres, null);
  assert.deepEqual(bagStatus(9, 12), { birds: 9, limit: 12, left: 3, over: false, atLimit: false });
  assert.equal(bagStatus(13, 12).over, true);
  assert.equal(bagStatus(12, 12).atLimit, true);
});

test("hunter setup skips outline and courses; team becomes the hunting group", () => {
  const base = { hasLocation: true, hasBoundary: false, courses: 0, coursesOutlined: 0, dogs: 1, seasonConfirmed: false, teamSize: 1, offlineSaved: false };
  const land = setupSteps(base).map((s) => s.id);
  assert.ok(land.includes("boundary") && land.includes("courses"));
  const hunt = setupSteps({ ...base, hunter: true });
  assert.ok(!hunt.some((s) => s.id === "boundary" || s.id === "courses"));
  assert.match(hunt.find((s) => s.id === "team")!.title, /hunting group/);
  assert.ok(LAND_ACTIONS.includes("counts") && LAND_ACTIONS.includes("harvest"));
});

test("coaching doesn't ask hunters to outline or draw courses", () => {
  const t: Tester = {
    key: "p:1", role: "owner", hunter: true, propertyId: "1", propertyName: "Silver Lake WMA", email: "x@example.com", firstName: "Sam",
    start: "2026-11-01T00:00:00Z", signedIn: true, outlined: false, courses: 0, coursesDrawn: 0, dogs: 0, activity: 0, lastActivity: null, sent: {},
  };
  assert.equal(stepDone("outline", t), true);
  assert.equal(stepDone("roster", t), true);
  assert.equal(stepDone("outline", { ...t, hunter: false }), false);
});

test("a hunter's kennel is named after them", async () => {
  const { personalKennel } = await import("../lib/places.ts");
  assert.equal(personalKennel("Mark A. Rumph"), "Rumph Kennel");
  assert.equal(personalKennel("D. French Slaughter"), "Slaughter Kennel");
  assert.equal(personalKennel("John Smith Jr."), "Smith Kennel");
  assert.equal(personalKennel(""), "My Kennel");
  assert.equal(personalKennel(null), "My Kennel");
});
