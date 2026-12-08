import { test } from "node:test";
import assert from "node:assert/strict";
import {
  needsAction,
  noteHref,
  noteKindFor,
  sendNotePath,
  signinNoteHref,
  touchesFor,
} from "../lib/alerts.ts";

test("touchesFor lists waitlist, invite and coaching emails in order", () => {
  const t = touchesFor(
    "Jo@Example.com",
    [
      {
        email: "jo@example.com",
        created_at: "2026-12-01T10:00:00Z",
        invited_at: "2026-12-02T10:00:00Z",
        source: "beta:instagram",
        heard_from: null,
      },
    ],
    [
      {
        at: "2026-12-08T13:20:00Z",
        property_id: null,
        detail: {
          step: "signin",
          email: "jo@example.com",
          auto: true,
        } as never,
      },
      {
        at: "2026-12-05T13:20:00Z",
        property_id: null,
        detail: { step: "signin", email: "other@example.com" },
      },
    ],
  );
  assert.deepEqual(
    t.map((x) => x.what),
    [
      "Joined the waitlist (via beta:instagram)",
      "Invite emailed",
      "Sign-in reminder (automatic)",
    ],
  );
});

test("touchesFor is empty for someone we never emailed", () => {
  assert.deepEqual(touchesFor("x@y.com", [], []), []);
});

test("signinNoteHref greets by first name and points at the login page", () => {
  const href = signinNoteHref("jbeck07@gmail.com");
  assert.ok(href.startsWith("mailto:jbeck07%40gmail.com?subject="));
  const body = decodeURIComponent(href.split("body=")[1]);
  assert.match(body, /^Hi Jbeck,/);
  assert.match(body, /coveytracker\.com\/login/);
  assert.match(body, /8-digit code/);
});

test("needsAction picks out the kinds a person should answer", () => {
  assert.equal(needsAction({ kind: "signup" }), true);
  assert.equal(needsAction({ kind: "stuck_signin" }), true);
  assert.equal(needsAction({ kind: "trouble" }), false);
});

test("sendNotePath records the note then opens it (kind, address, alert)", () => {
  const p = sendNotePath("signin", "jo@example.com", "a1");
  assert.equal(p, "/admin/send?kind=signin&to=jo%40example.com&alert=a1");
});

test("noteKindFor maps alerts to the right note", () => {
  assert.equal(noteKindFor("stuck_signin"), "signin");
  assert.equal(noteKindFor("account"), "signin");
  assert.equal(noteKindFor("first_signin"), "welcome");
  assert.equal(noteKindFor("trouble"), null);
});

test("a personal note shows in the person's touches", () => {
  const t = touchesFor(
    "jo@example.com",
    [],
    [
      {
        at: "2026-12-08T15:00:00Z",
        property_id: null,
        detail: {
          step: "signin",
          email: "jo@example.com",
          via: "note",
        } as never,
      },
    ],
  );
  assert.deepEqual(
    t.map((x) => x.what),
    ["Sign-in reminder (personal note)"],
  );
  assert.match(
    decodeURIComponent(noteHref("welcome", "jo@example.com")),
    /Glad you're in/,
  );
});
