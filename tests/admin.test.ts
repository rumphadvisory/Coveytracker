import { test } from "node:test";
import assert from "node:assert/strict";
import { accountSummaries, dropoffs, groupEvents, inviteEmail, overview, userSummaries } from "../lib/admin.ts";
import type { AdminProperty } from "../lib/admin.ts";

const ring = [[[-85.6, 32], [-85.59, 32], [-85.59, 32.01], [-85.6, 32.01]]] as [number, number][][];
const props: AdminProperty[] = [
  { id: "p1", name: "WindSong", lat: 32, lng: -85.6, boundary: [{ name: "W", rings: ring }], hunting_season: { season: "2026-2027", state: "AL", type: "wild", start: "2026-11-07", end: "2027-02-28" }, owner_id: "u1", created_at: "2026-11-01T00:00:00Z" },
  { id: "p2", name: "Sand Road Farm", lat: null, lng: null, boundary: null, owner_id: "u2", created_at: "2026-11-20T00:00:00Z" },
];
const users = [
  { id: "u1", email: "mark@example.com", created_at: "2026-10-01T00:00:00Z", last_sign_in_at: "2026-11-28T10:00:00Z" },
  { id: "u2", email: "ethan@example.com", created_at: "2026-11-20T00:00:00Z", last_sign_in_at: null },
  { id: "u3", email: "new@example.com", created_at: "2026-11-27T00:00:00Z", last_sign_in_at: "2026-11-27T00:00:00Z" },
];
const members = [
  { property_id: "p1", user_id: "u1", role: "owner" },
  { property_id: "p1", user_id: "u2", role: "handler" },
  { property_id: "p2", user_id: "u2", role: "owner" },
];
const activity = [
  { property_id: "p1", at: "2026-11-28T15:00:00Z", user_id: "u1", kind: "scout" as const },
  { property_id: "p1", at: "2026-11-27", user_id: "u2", kind: "hunt" as const },
  { property_id: "p1", at: "2026-11-27T09:00:00Z", user_id: "u2", kind: "mark" as const },
];

test("account summaries roll up setup and activity", () => {
  const a = accountSummaries({
    properties: props, members, invites: [{ property_id: "p2" }], users,
    courses: [{ property_id: "p1", boundary: [{ name: "c", rings: ring }] }, { property_id: "p1", boundary: null }],
    dogs: [{ property_id: "p1" }], activity, season: "2026-2027",
  });
  assert.equal(a[0].id, "p1"); // most recently active first
  assert.equal(a[0].ownerEmail, "mark@example.com");
  assert.equal(a[0].team, 2);
  assert.equal(a[0].hunts, 1);
  assert.equal(a[0].marks, 1);
  assert.equal(a[0].scouting, 1);
  assert.equal(a[0].lastActivity, "2026-11-28T15:00:00Z");
  assert.equal(a[0].setupTotal, 6); // offline maps left out
  assert.equal(a[0].setupDone, 5); // courses not all drawn
  assert.equal(a[0].seasonConfirmed, true);
  assert.equal(a[1].setupDone, 1); // only team (owner + invite)
  assert.equal(a[1].lastActivity, null);

  const d = dropoffs(users, members, a);
  assert.deepEqual(d.noProperty.map((u) => u.email), ["new@example.com"]);
  assert.deepEqual(d.noActivity.map((x) => x.name), ["Sand Road Farm"]);
  assert.deepEqual(d.stalledSetup.map((x) => x.name), ["Sand Road Farm"]);

  const u = userSummaries(users, members, props, activity);
  assert.equal(u.find((x) => x.id === "u2")!.properties.length, 2);
  assert.equal(u.find((x) => x.id === "u2")!.lastSeen, "2026-11-27T09:00:00Z");

  const o = overview({ now: new Date("2026-11-29T00:00:00Z"), accounts: a, users, activity, tickets: [{ status: "new" }, { status: "closed" }], events: [{ kind: "error", created_at: "2026-11-28T00:00:00Z" }], waitlist: [{ invited_at: null, created_at: "2026-11-27T00:00:00Z", source: "beta:instagram" }, { invited_at: "x", created_at: "2026-10-01T00:00:00Z", source: "home" }] });
  assert.deepEqual(o, { accounts: 2, activeAccounts7d: 1, users: 3, newUsers7d: 1, hunts7d: 1, marks7d: 2, openTickets: 1, errors7d: 1, waitlist: 2, waitlistNotInvited: 1, waitlist7d: 1, waitlistBeta: 1 });
});

test("trouble groups line up repeats", () => {
  const g = groupEvents([
    { kind: "error", message: "Failed at row 12 for 4f1c2a9e-1111-2222-3333-444455556666", user_id: "u1", created_at: "2026-11-28T01:00:00Z", page: "/home", device: "iOS 18 · Safari" },
    { kind: "error", message: "Failed at row 99 for 9a9a9a9a-1111-2222-3333-444455556666", user_id: "u2", created_at: "2026-11-28T03:00:00Z", page: "/field", device: "Android 15 · Chrome" },
    { kind: "stuck_upload", message: "permission denied", user_id: "u1", created_at: "2026-11-27T01:00:00Z", page: "/scout", device: null },
  ]);
  assert.equal(g.length, 2);
  assert.equal(g[0].count, 2);
  assert.equal(g[0].users, 2);
  assert.equal(g[0].message, "Failed at row # for <id>");
  assert.deepEqual(g[0].pages, ["/home", "/field"]);
  assert.equal(g[0].lastSeen, "2026-11-28T03:00:00Z");
});

test("invite email", () => {
  const m = inviteEmail("Ethan Smith");
  assert.match(m.subject, /private beta/);
  assert.match(m.body, /^Hi Ethan,/);
  assert.match(m.body, /coveytracker\.com\/login/);
});
