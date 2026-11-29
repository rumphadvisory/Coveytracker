import { test } from "node:test";
import assert from "node:assert/strict";
import { dismissedRecently, platformFor } from "../lib/install.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const FB = IPHONE + " [FBAN/FBIOS;FBAV/490.0]";
const IG = ANDROID + " Instagram 350.0.0";

test("platform from the browser", () => {
  assert.equal(platformFor(IPHONE), "ios");
  assert.equal(platformFor(IPAD, 5), "ios"); // iPadOS looks like a Mac with touch
  assert.equal(platformFor(IPAD, 0), "desktop"); // a real Mac
  assert.equal(platformFor(ANDROID), "android");
  assert.equal(platformFor(FB), "inapp");
  assert.equal(platformFor(IG), "inapp");
});

test("Not now hides it for two weeks", () => {
  const now = Date.UTC(2026, 10, 28);
  assert.equal(dismissedRecently(null, now), false);
  assert.equal(dismissedRecently(String(now - 3 * 86_400_000), now), true);
  assert.equal(dismissedRecently(String(now - 15 * 86_400_000), now), false);
  assert.equal(dismissedRecently("garbage", now), false);
});
