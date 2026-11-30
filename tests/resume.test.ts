import { test } from "node:test";
import assert from "node:assert/strict";
import { launchTarget, parseLastPage } from "../lib/resume.ts";

const now = 1_800_000_000_000;
const recent = (path: string) => ({ path, at: now - 20 * 60_000 });

test("an old icon that opens Field Mode goes Home when no hunt is running", () => {
  assert.equal(launchTarget("/field", null, now, false), "/home");
});
test("a hunt in progress always opens Field Mode", () => {
  assert.equal(launchTarget("/home", recent("/map"), now, true), "/field");
  assert.equal(launchTarget("/field", recent("/map"), now, true), null);
});
test("resume the page you were last on if it was recent", () => {
  assert.equal(launchTarget("/home", recent("/hunt?id=abc"), now, false), "/hunt?id=abc");
  assert.equal(launchTarget("/field", recent("/scout"), now, false), "/scout");
  assert.equal(launchTarget("/home", { path: "/scout", at: now - 13 * 3600_000 }, now, false), null, "too old: stay Home");
  assert.equal(launchTarget("/home", recent("/home"), now, false), null);
  assert.equal(launchTarget("/home", recent("/onboarding"), now, false), null);
});
test("a direct link is respected", () => {
  assert.equal(launchTarget("/hunt?id=x", recent("/map"), now, false), null);
});
test("saved page is validated", () => {
  assert.deepEqual(parseLastPage(JSON.stringify({ path: "/map", at: 5 })), { path: "/map", at: 5 });
  assert.equal(parseLastPage(JSON.stringify({ path: "//evil.com", at: 5 })), null);
  assert.equal(parseLastPage("nope"), null);
});
