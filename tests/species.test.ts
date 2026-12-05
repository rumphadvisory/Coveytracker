import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sightingTally,
  sightingTitle,
  speciesInfo,
  tallyText,
} from "../lib/species.ts";

test("speciesInfo falls back to other", () => {
  assert.equal(speciesInfo("woodcock").label, "Woodcock");
  assert.equal(speciesInfo("unicorn").id, "other");
  assert.equal(speciesInfo(null).id, "other");
});

test("sightingTitle", () => {
  assert.equal(
    sightingTitle({ species: "woodcock", category: "flushed", birds: 2 }),
    "Woodcock flushed · 2",
  );
  assert.equal(
    sightingTitle({ species: "coyote", category: "seen", birds: null }),
    "Coyote seen",
  );
  assert.equal(
    sightingTitle({ species: "turkey", category: null, birds: 1 }),
    "Wild turkey",
  );
});

test("sightingTally counts sightings and animals, ignores quail marks", () => {
  const t = sightingTally([
    { type: "sighting", species: "woodcock", birds: null },
    { type: "sighting", species: "woodcock", birds: 3 },
    { type: "sighting", species: "coyote", birds: 1 },
    { type: "covey", species: "quail", birds: 12 },
  ]);
  assert.equal(t.length, 2);
  assert.deepEqual(
    [t[0].species.id, t[0].sightings, t[0].animals],
    ["woodcock", 2, 4],
  );
  assert.equal(tallyText(t), "4 woodcock, 1 coyote");
});
