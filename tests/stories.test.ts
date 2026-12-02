import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHandle, creditLine, locationWarnings, postText, US_STATES } from "../lib/stories.ts";

test("de-identified by default, by state", () => {
  assert.equal(creditLine({ state: "AL", tag_me: false, instagram: null, facebook: null }), "Shared by a CoveyTracker member in Alabama");
  assert.equal(creditLine({ state: null, tag_me: false, instagram: null, facebook: null }), "Shared by a CoveyTracker member");
  // A handle given but tagging not chosen stays anonymous.
  assert.equal(creditLine({ state: "VA", tag_me: false, instagram: "pinehill", facebook: null }), "Shared by a CoveyTracker member in Virginia");
  assert.equal(Object.keys(US_STATES).length, 50);
});

test("tagged only when asked, per network", () => {
  const c = { state: "GA", tag_me: true, instagram: "pinehill.dogs", facebook: "PineHillKennel" };
  assert.equal(creditLine(c, "instagram"), "Shared by @pinehill.dogs");
  assert.equal(creditLine(c, "facebook"), "Shared by @PineHillKennel");
  assert.equal(creditLine({ ...c, facebook: null }, "facebook"), "Shared by pinehill.dogs");
  assert.ok(postText({ ...c, caption: "Twelve birds got up at the creek." }).includes("#bobwhite"));
});

test("handles are cleaned and checked", () => {
  assert.equal(cleanHandle("@pinehill.dogs", "instagram"), "pinehill.dogs");
  assert.equal(cleanHandle("https://www.instagram.com/pinehill.dogs/", "instagram"), "pinehill.dogs");
  assert.equal(cleanHandle("bad handle!", "instagram"), null);
  assert.equal(cleanHandle("PineHill_Kennel", "facebook"), null); // no underscores on Facebook
  assert.equal(cleanHandle("", "facebook"), null);
});

test("captions are checked for whereabouts", () => {
  assert.deepEqual(locationWarnings("Covey at 31.1803, -84.0211 this morning"), ["It looks like it includes coordinates."]);
  assert.equal(locationWarnings("Twelve birds at Pine Hill this morning", "Pine Hill")[0], "It names the place (Pine Hill).");
  assert.deepEqual(locationWarnings("Twelve birds this morning", "Pine Hill"), []);
});
