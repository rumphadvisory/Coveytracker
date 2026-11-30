import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTesters, coach, coachAll, coachMessage, stepDone, type Tester } from "../lib/coaching.ts";

const now = Date.parse("2026-12-10T15:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
const base = (over: Partial<Tester> = {}): Tester => ({
  key: "p:1",
  role: "owner",
  propertyId: "p1",
  propertyName: "Holly Brook",
  email: "french@x.com",
  firstName: "French",
  start: daysAgo(2),
  signedIn: true,
  outlined: false,
  courses: 0,
  coursesDrawn: 0,
  dogs: 0,
  activity: 0,
  lastActivity: null,
  sent: {},
  ...over,
});

test("steps tick off from the account's data", () => {
  assert.equal(stepDone("signin", base()), true);
  assert.equal(stepDone("signin", base({ propertyId: null })), false);
  assert.equal(stepDone("outline", base({ outlined: true })), true);
  assert.equal(stepDone("roster", base({ courses: 2, coursesDrawn: 1, dogs: 3 })), false);
  assert.equal(stepDone("roster", base({ courses: 2, coursesDrawn: 2, dogs: 3 })), true);
  assert.equal(stepDone("first-use", base({ activity: 1 })), true);
  assert.equal(stepDone("habits", base()), false);
  assert.equal(stepDone("habits", base({ sent: { habits: daysAgo(1) } })), true);
});

test("day 2 with no outline: the outline touch is due, later steps upcoming", () => {
  const c = coach(base(), now);
  assert.equal(c.day, 2);
  assert.equal(c.next?.step.id, "outline");
  assert.equal(c.next?.status, "due");
  assert.deepEqual(c.steps.map((s) => s.status), ["done", "due", "upcoming", "upcoming", "upcoming", "upcoming"]);
});

test("a sent touch waits, then comes due again as a follow-up; late steps go overdue", () => {
  const waiting = coach(base({ sent: { outline: daysAgo(1) } }), now);
  assert.equal(waiting.steps[1].status, "sent");
  assert.equal(waiting.next, null);
  const followUp = coach(base({ start: daysAgo(6), sent: { outline: daysAgo(5) } }), now);
  assert.equal(followUp.next?.step.id, "outline");
  assert.equal(followUp.next?.followUp, true);
  assert.equal(followUp.next?.status, "overdue");
});

test("before signing in, only the sign-in touch is due", () => {
  const c = coach(base({ propertyId: null, signedIn: false, start: daysAgo(12), sent: { signin: daysAgo(1) } }), now);
  assert.equal(c.next, null);
  assert.equal(c.quiet, false);
  assert.deepEqual(c.steps.map((s) => s.status), ["sent", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming"]);
});

test("quiet testers are flagged until a quiet note is sent", () => {
  const quiet = base({ start: daysAgo(20), outlined: true, courses: 1, coursesDrawn: 1, dogs: 1, activity: 3, lastActivity: daysAgo(12), sent: { habits: daysAgo(6) } });
  assert.equal(coach(quiet, now).quiet, true);
  assert.equal(coach({ ...quiet, sent: { ...quiet.sent, quiet: daysAgo(2) } }, now).quiet, false);
});

test("most urgent first: overdue before due before on-track", () => {
  const order = coachAll(
    [
      base({ key: "ok", firstName: "Ann", outlined: true, start: daysAgo(1) }),
      base({ key: "due", firstName: "Bo", start: daysAgo(1) }),
      base({ key: "late", firstName: "Cy", start: daysAgo(9) }),
    ],
    now,
  ).map((c) => c.tester.key);
  assert.deepEqual(order, ["late", "due", "ok"]);
});

test("everyone is listed: owners (admins too), team members, signed-up without a property, invited", () => {
  const testers = buildTesters({
    properties: [
      { id: "p1", name: "Holly Brook", owner_id: "u1", created_at: daysAgo(3), boundary: [{ rings: [] }] },
      { id: "p2", name: "Rumph Family Farms", owner_id: "admin", created_at: daysAgo(30), boundary: [{ rings: [[[0, 0]]] }] },
    ],
    members: [
      { property_id: "p1", user_id: "u1", role: "owner" },
      { property_id: "p2", user_id: "admin", role: "owner" },
      { property_id: "p1", user_id: "dogman", role: "handler" },
    ],
    users: [
      { id: "u1", email: "French@x.com" },
      { id: "admin", email: "me@x.com" },
      { id: "dogman", email: "dog@x.com", created_at: daysAgo(2) },
      { id: "u3", email: "signed@x.com", created_at: daysAgo(2) },
    ],
    courses: [{ property_id: "p1", boundary: null }],
    dogs: [{ property_id: "p1" }],
    accounts: [{ id: "p1", hunts: 0, marks: 2, scouting: 0, counts: 0, lastActivity: daysAgo(1) }],
    activity: [{ user_id: "dogman", at: daysAgo(1) }],
    waitlist: [
      { name: "D. French Slaughter", email: "french@x.com", invited_at: daysAgo(4) },
      { name: "Pending Person", email: "pending@x.com", invited_at: daysAgo(2) },
      { name: "Signed Up", email: "signed@x.com", invited_at: daysAgo(2) },
      { name: "Not Invited", email: "later@x.com", invited_at: null },
    ],
    sent: [{ at: daysAgo(1), property_id: "p1", detail: { step: "outline", email: "french@x.com" } }],
  });
  assert.deepEqual(testers.map((t) => t.key), ["p:p1", "p:p2", "u:dogman", "u:u3", "w:pending@x.com"]);
  const hb = testers[0];
  assert.equal(hb.firstName, "French"); // initials skipped
  assert.equal(hb.outlined, false); // a named parcel with no rings isn't an outline
  assert.equal(hb.start, daysAgo(4)); // coaching starts at the invite
  assert.equal(hb.activity, 2);
  assert.equal(hb.sent.outline, daysAgo(1));
  const dogman = testers[2];
  assert.equal(dogman.role, "member");
  assert.equal(dogman.activity, 1);
  assert.equal(dogman.sent.outline, undefined); // the owner's touch isn't the team member's
  assert.equal(stepDone("outline", dogman), true); // setup is the owner's job
  assert.equal(testers[3].signedIn, true);
  assert.equal(testers[3].propertyId, null);
  assert.match(coachMessage("signin", testers[3]).text, /haven't set up your property/);
  assert.equal(testers[4].signedIn, false);
});

test("messages are plain, named and say where to tap", () => {
  const m = coachMessage("outline", base());
  assert.match(m.text, /^Hi French,/);
  assert.match(m.text, /Outline the property/);
  assert.match(m.subject, /Holly Brook/);
  assert.match(coachMessage("signin", base({ firstName: "" })).text, /^Hi there,/);
  assert.match(coachMessage("signin", base({ signedIn: false, propertyId: null })).text, /french@x\.com/);
});

test("the coaching-run edge function carries the current cadence (npm run build:functions)", async () => {
  const { readFileSync } = await import("node:fs");
  const lib = readFileSync(new URL("../lib/coaching.ts", import.meta.url), "utf8");
  const fn = readFileSync(new URL("../supabase/functions/coaching-run/index.ts", import.meta.url), "utf8");
  assert.ok(fn.includes(lib), "supabase/functions/coaching-run/index.ts is stale: run npm run build:functions");
});
