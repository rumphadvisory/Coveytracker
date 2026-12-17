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
