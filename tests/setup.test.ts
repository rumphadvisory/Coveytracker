import { test } from "node:test";
import assert from "node:assert/strict";
import { setupSteps } from "../lib/setup.ts";

const base = { hasLocation: true, hasBoundary: false, courses: 0, coursesOutlined: 0, dogs: 0, seasonConfirmed: false, teamSize: 1, offlineSaved: false };

test("new property: location done, the rest to do, courses step asks for names", () => {
  const s = setupSteps(base);
  assert.equal(s.length, 7);
  assert.deepEqual(s.filter((x) => x.done).map((x) => x.id), ["location"]);
  assert.equal(s.find((x) => x.id === "courses")!.title, "Add your courses");
});

test("courses named but not drawn, then drawn", () => {
  const s = setupSteps({ ...base, courses: 5, coursesOutlined: 2 });
  const c = s.find((x) => x.id === "courses")!;
  assert.equal(c.title, "Draw your course outlines");
  assert.match(c.why, /2 of 5 courses drawn/);
  assert.equal(c.done, false);
  assert.equal(setupSteps({ ...base, courses: 5, coursesOutlined: 5 }).find((x) => x.id === "courses")!.done, true);
});

test("team step counts invites and hides when unknown", () => {
  assert.equal(setupSteps({ ...base, teamSize: 2 }).find((x) => x.id === "team")!.done, true);
  assert.equal(setupSteps({ ...base, teamSize: null }).some((x) => x.id === "team"), false);
});

test("everything done", () => {
  const s = setupSteps({ hasLocation: true, hasBoundary: true, courses: 3, coursesOutlined: 3, dogs: 4, seasonConfirmed: true, teamSize: 3, offlineSaved: true });
  assert.ok(s.every((x) => x.done));
});
