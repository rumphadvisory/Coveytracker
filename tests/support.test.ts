import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSession, isActive, isReadOnlyError, parseSupport, ReadOnlyError, supportNoticeEmail, timeLeft } from "../lib/support.ts";

const now = Date.parse("2026-12-01T15:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

test("support view parses only well-formed values", () => {
  assert.equal(parseSupport(null), null);
  assert.equal(parseSupport("not json"), null);
  assert.equal(parseSupport(JSON.stringify({ propertyId: "p1", mode: "edit" })), null);
  assert.deepEqual(parseSupport(JSON.stringify({ propertyId: "p1", propertyName: "Pine Hill", mode: "view", sessionId: "s1" })), {
    propertyId: "p1",
    propertyName: "Pine Hill",
    mode: "view",
  });
  assert.deepEqual(parseSupport(JSON.stringify({ propertyId: "p1", mode: "support", sessionId: "s1", expiresAt: "2026-12-08T15:00:00Z" })), {
    propertyId: "p1",
    propertyName: "this account",
    mode: "support",
    sessionId: "s1",
    expiresAt: "2026-12-08T15:00:00Z",
  });
});

test("a session is active until it ends or expires", () => {
  assert.equal(isActive({ ended_at: null, expires_at: iso(now + 60_000) }, now), true);
  assert.equal(isActive({ ended_at: null, expires_at: iso(now - 1) }, now), false);
  assert.equal(isActive({ ended_at: iso(now - 10), expires_at: iso(now + 60_000) }, now), false);
});

test("the newest active session wins", () => {
  const rows = [
    { id: "old", started_at: "2026-11-20T00:00:00Z", ended_at: null, expires_at: iso(now + 1000) },
    { id: "ended", started_at: "2026-11-30T00:00:00Z", ended_at: "2026-11-30T01:00:00Z", expires_at: iso(now + 1000) },
    { id: "new", started_at: "2026-11-29T00:00:00Z", ended_at: null, expires_at: iso(now + 1000) },
    { id: "expired", started_at: "2026-12-01T00:00:00Z", ended_at: null, expires_at: iso(now - 1000) },
  ];
  assert.equal(activeSession(rows, now)?.id, "new");
  assert.equal(activeSession([], now), null);
});

test("time left reads in days, then hours", () => {
  assert.equal(timeLeft(iso(now + 7 * 86_400_000), now), "7 days left");
  assert.equal(timeLeft(iso(now + 5 * 3_600_000 + 60_000), now), "5 hours left");
  assert.equal(timeLeft(iso(now + 20 * 60_000), now), "ends soon");
  assert.equal(timeLeft(iso(now - 1), now), "ended");
});

test("read-only errors are recognized", () => {
  assert.equal(isReadOnlyError(new ReadOnlyError()), true);
  assert.equal(isReadOnlyError(new Error("other")), false);
});

test("the owner email says what support can and can't do and how to end it", () => {
  const m = supportNoticeEmail({ ownerName: "Ethan Smith", propertyName: "Pine Hill", expiresAt: "2026-12-08T15:00:00Z", reason: "Fix the course outline" });
  assert.equal(m.subject, "CoveyTracker support access for Pine Hill");
  assert.match(m.body, /^Hi Ethan,/);
  assert.match(m.body, /help with: Fix the course outline/);
  assert.match(m.body, /can't delete your property or change its owner/);
  assert.match(m.body, /Manage, then Team, and tap End access/);
});
