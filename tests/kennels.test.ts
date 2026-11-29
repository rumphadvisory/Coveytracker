import { test } from "node:test";
import assert from "node:assert/strict";
import { careerSummary } from "../lib/kennels.ts";

test("career rolls up seasons and properties", () => {
  const c = careerSummary([
    { season: "2025-2026", property_name: "Rumph Family Farms", hunts: 10, contacts: 30, hours: 20, miles: 40 },
    { season: "2026-2027", property_name: "Rumph Family Farms", hunts: 4, contacts: 14, hours: 8, miles: 18 },
    { season: "2026-2027", property_name: "Pine Hill (guest)", hunts: 1, contacts: 5, hours: 2, miles: 4.5 },
  ]);
  assert.equal(c.total.hunts, 15);
  assert.equal(c.total.contacts, 49);
  assert.equal(c.total.properties, 2);
  assert.equal(c.total.perHour, 49 / 30);
  assert.deepEqual(c.seasons.map((s) => [s.label, s.contacts, s.properties]), [["2026-2027", 19, 2], ["2025-2026", 30, 1]]);
  assert.equal(c.properties[0].label, "Rumph Family Farms");
  assert.equal(careerSummary([]).total.perHour, null);
});
