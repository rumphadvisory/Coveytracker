import { test } from "node:test";
import assert from "node:assert/strict";
import { FAQ, searchFaq } from "../lib/faq.ts";
import { MAX_PER_SESSION, deviceSummary, newThrottle, shouldSend } from "../lib/telemetry.ts";

test("FAQ search matches every word, across question and answer", () => {
  const all = FAQ.reduce((a, s) => a + s.items.length, 0);
  assert.ok(all >= 20);
  assert.equal(searchFaq("").reduce((a, s) => a + s.items.length, 0), all);
  const garmin = searchFaq("garmin gpx");
  assert.deepEqual(garmin.flatMap((s) => s.items.map((i) => i.id)), ["garmin", "boundary", "no-phone"]); // boundary files and after-the-hunt tracks can come from Garmin too
  assert.ok(searchFaq("signal").some((s) => s.items.some((i) => i.id === "offline")));
  assert.equal(searchFaq("zzzz nothing").length, 0);
  // FAQ ids are unique (used as page anchors)
  const ids = FAQ.flatMap((s) => s.items.map((i) => i.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("trouble signals are sent once each, up to a cap", () => {
  const t = newThrottle();
  assert.equal(shouldSend(t, "error", "boom"), true);
  assert.equal(shouldSend(t, "error", "boom"), false);
  assert.equal(shouldSend(t, "stuck_upload", "boom"), true); // different kind
  for (let i = 0; i < 100; i++) shouldSend(t, "error", `e${i}`);
  assert.equal(t.sent, MAX_PER_SESSION);
});

test("device summary has no identifiers", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  assert.equal(deviceSummary(iphone, 390, true), "iOS 18.1 · Safari · home-screen app · 390px");
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.equal(deviceSummary(android), "Android 15 · Chrome");
  assert.match(deviceSummary(iphone + " [FBAN/FBIOS]"), /in Facebook\/Instagram/);
});
