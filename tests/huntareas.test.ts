import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCrops, parseFieldTable, prepPlan, readyText, readyWindow, scoutSummary, setupSteps } from "../lib/huntAreas.ts";

test("a field table pasted from Excel, with headers", () => {
  const t = "Field\tAcres\tPlanted\tElectric Fence\tBurn\tHunters\nField 1\t4\tMillet\tNo\tYes\t5\nField 5\t1.8\tSunflower and millet\tYes\tYes\t4\n\t\t\t\t\t\n";
  const r = parseFieldTable(t);
  assert.equal(r.fields.length, 2);
  assert.deepEqual(r.fields[1], { name: "Field 5", acres: 1.8, crops: ["sunflower", "millet"], stands: 4, electricFence: true, burn: true });
  assert.deepEqual(r.fields[0].burn, true);
  assert.equal(r.fields[0].electricFence, false);
});

test("no header: name, acres, crop, stands", () => {
  const r = parseFieldTable("Upper, 4 ac, browntop, 5\nPond field, 2, milo, 3");
  assert.deepEqual(r.fields.map((f) => [f.name, f.acres, f.crops, f.stands]), [
    ["Upper", 4, ["millet"], 5],
    ["Pond field", 2, ["sorghum"], 3],
  ]);
});

test("crops and when a field is ready", () => {
  assert.deepEqual(parseCrops("Sunflower + wheat"), ["sunflower", "wheat"]);
  const w = readyWindow(["sunflower", "millet"], "2026-05-13")!;
  assert.deepEqual(w, { from: "2026-08-11", to: "2026-08-31" });
  assert.equal(readyText(w, "2026-08-20"), "Ready now");
  assert.equal(readyText(w, "2026-08-01"), "Ready in 10 days");
  assert.equal(readyWindow(["wheat"], "2026-05-13"), null);
});

test("prep plan from a planting date", () => {
  const p = prepPlan(["sunflower"], "2026-05-13", false);
  assert.deepEqual(p.map((s) => [s.key, s.date]), [
    ["burndown", "2026-04-23"], ["bushhog", "2026-04-30"], ["till", "2026-05-13"], ["plant", "2026-05-13"],
    ["pre", "2026-05-13"], ["post", "2026-06-12"], ["strips", "2026-08-11"],
  ]);
  assert.equal(p.at(-1)!.label, "Mow strips");
  assert.equal(prepPlan(["millet"], "2026-05-19", true).at(-1)!.kind, "burn");
});

test("scouting trend and setup progress", () => {
  const m = (birds: number, ts: string) => ({ id: ts, area_id: "a", type: "sighting", species: "dove", birds, timestamp: ts }) as never;
  const s = scoutSummary([m(20, "2026-08-20"), m(60, "2026-08-27"), m(5, "2026-08-10")], "a");
  assert.equal(s.last!.birds, 60);
  assert.equal(s.trend, "up");
  const area = { archived: false, stands: [], stand_count: 3, crops: ["millet"], planted_on: null } as never;
  assert.deepEqual(setupSteps([area]).map((x) => x.done), [true, true, false]);
  assert.deepEqual(setupSteps([]).map((x) => x.done), [false, false, false]);
});

const field = (over: Record<string, unknown> = {}) =>
  ({ id: "a1", property_id: "p", kind: "dove_field", name: "Upper", acres: 4, boundary: null, lat: null, lng: null, crops: [], planted_on: null,
     electric_fence: null, burn: null, stand_count: null, stands: [], hazards: [], notes: null, sort: 0, archived: false, created_by: null, created_at: "" , ...over }) as never;

test("dove nudge follows the season and setup", async () => {
  const { doveNudge } = await import("../lib/huntAreas.ts");
  assert.equal(doveNudge({ areas: [], today: "2026-12-18", canManage: true })?.id, undefined);
  assert.equal(doveNudge({ areas: [], today: "2027-03-02", canManage: true })?.title, "Hunting doves this fall?");
  assert.equal(doveNudge({ areas: [], today: "2027-03-02", canManage: false }), null);
  assert.equal(doveNudge({ areas: [], today: "2027-03-02", canManage: true, game: ["quail"] }), null);
  assert.equal(doveNudge({ areas: [], today: "2026-12-18", canManage: true, game: ["quail", "dove"] })?.href, "/dove?setup=1");
  assert.equal(doveNudge({ areas: [field()], today: "2027-03-02", canManage: true })?.href, "/dove?setup=stands");
  const done = field({ stand_count: 5, crops: ["millet"], planted_on: "2027-05-20" });
  assert.equal(doveNudge({ areas: [done], today: "2027-03-02", canManage: true }), null);
  assert.equal(doveNudge({ areas: [done], today: "2027-08-20", canManage: false })?.id, "dove-opener:2027");
});

test("fields from parcels and courses already outlined", async () => {
  const { mappedCandidates } = await import("../lib/huntAreas.ts");
  const sq = (x: number) => [[[x, 33], [x + 0.002, 33], [x + 0.002, 33.002], [x, 33.002]]] as [number, number][][];
  const r = mappedCandidates(
    [{ name: "North tract", rings: sq(-84), id: "n1" }, { name: "Not drawn", rings: [] }],
    [{ id: "c1", name: "Upper", boundary: [{ name: "Upper", rings: sq(-84.01) }] }, { id: "c2", name: "Bottom", boundary: [{ name: "x", rings: sq(-84.02) }] }],
    [field()],
  );
  assert.deepEqual(r.map((c) => [c.key, c.name, c.from]), [["p:n1", "North tract", "parcel"], ["c:c2", "Bottom", "course"]]);
  assert.ok(r[1].acres > 10 && r[1].acres < 13);
  assert.equal(r[1].boundary[0].name, "Bottom");
});

test("planting window works back from the opener", async () => {
  const { plantingWindow, nextOpener } = await import("../lib/huntAreas.ts");
  assert.deepEqual(plantingWindow(["sunflower"], "2027-09-01"), { from: "2027-05-14", to: "2027-06-03" });
  assert.deepEqual(plantingWindow(["millet", "wheat"], "2027-09-01"), { from: "2027-06-03", to: "2027-07-03" });
  assert.equal(plantingWindow(["wheat"], "2027-09-01"), null);
  assert.equal(nextOpener("2026-12-18"), "2027-09-01");
  assert.equal(nextOpener("2027-05-20"), "2027-09-01");
});

test("field work log and the 10-day bait clock", async () => {
  const { baitStatus, workLabel, workDetail, fieldWork } = await import("../lib/huntAreas.ts");
  const w = (date: string, notes: string, created = "") => ({ id: date + notes, area_id: "a1", status: "done", date, notes, created_at: created }) as never;
  assert.equal(workLabel(w("2026-12-19", "Dove work: Fed\n50 lb milo")), "Fed");
  assert.equal(workDetail(w("2026-12-19", "Dove work: Fed\n50 lb milo")), "50 lb milo");
  assert.equal(workLabel(w("2026-06-01", "Dove prep: Till\nUpper")), "Till");
  assert.equal(baitStatus([], "a1", "2026-12-19"), null);
  const fed = w("2026-12-19", "Dove work: Fed\n50 lb milo");
  assert.deepEqual(baitStatus([fed], "a1", "2026-12-20"), { state: "baited", fedOn: "2026-12-19" });
  const gone = w("2026-12-28", "Dove work: Feed all gone");
  assert.deepEqual(baitStatus([fed, gone], "a1", "2027-01-02"), { state: "waiting", goneOn: "2026-12-28", clearOn: "2027-01-07" });
  assert.deepEqual(baitStatus([fed, gone], "a1", "2027-01-07"), { state: "clear", clearOn: "2027-01-07" });
  assert.equal(baitStatus([fed, gone], "a1", "2027-03-01"), null);
  // Fed again after it was gone: baited again. Same day: the later entry wins.
  assert.equal(baitStatus([fed, gone, w("2027-01-03", "Dove work: Fed")], "a1", "2027-01-04")!.state, "baited");
  const sameDay = [w("2026-12-19", "Dove work: Fed", "2026-12-19T10:00:00Z"), w("2026-12-19", "Dove work: Feed all gone", "2026-12-19T16:00:00Z")];
  assert.equal(baitStatus(sameDay, "a1", "2026-12-20")!.state, "waiting");
  assert.equal(fieldWork([w("2026-12-01", "x"), { ...(w("2026-12-05", "y") as object), status: "planned" } as never], "a1").length, 1);
});

test("work logged from a card is not a prep step", async () => {
  const { prepStatus } = await import("../lib/huntAreas.ts");
  const rows = [
    { id: "1", area_id: "a1", status: "done", date: "2026-12-19", notes: "Dove work: Fed\n50 lb" },
    { id: "2", area_id: "a1", status: "planned", date: "2027-05-01", notes: "Dove prep: Till\nUpper" },
  ] as never;
  assert.deepEqual(prepStatus(rows, "a1"), { done: 0, total: 1, next: (rows as never[])[1] });
});
