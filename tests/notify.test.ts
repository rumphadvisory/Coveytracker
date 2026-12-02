import { test } from "node:test";
import assert from "node:assert/strict";
import { emailAllowed, emailFooter, nextSeasonStart, unsubscribeHeaders, unsubscribeUrl } from "../lib/notify.ts";
import { readFileSync } from "node:fs";

const on = { briefing: true, coaching: true, paused_until: null, unsubscribed_at: null };

test("who may get which email", () => {
  assert.equal(emailAllowed(null, "coaching", "2026-12-02"), true);
  assert.equal(emailAllowed(on, "briefing", "2026-12-02"), true);
  assert.equal(emailAllowed({ ...on, coaching: false }, "coaching", "2026-12-02"), false);
  assert.equal(emailAllowed({ ...on, coaching: false }, "briefing", "2026-12-02"), true);
  assert.equal(emailAllowed({ ...on, unsubscribed_at: "2026-12-01T00:00:00Z" }, "briefing", "2026-12-02"), false);
  assert.equal(emailAllowed({ ...on, paused_until: "2027-08-01" }, "briefing", "2026-12-02"), false);
  assert.equal(emailAllowed({ ...on, paused_until: "2027-08-01" }, "briefing", "2027-08-01"), true);
});

test("pause until next season means August 1", () => {
  assert.equal(nextSeasonStart("2026-12-02"), "2027-08-01");
  assert.equal(nextSeasonStart("2027-06-15"), "2027-08-01");
  assert.equal(nextSeasonStart("2027-08-01"), "2028-08-01");
});

test("unsubscribe links and footer", () => {
  assert.equal(unsubscribeUrl("https://x.com", "abc"), "https://x.com/unsubscribe?t=abc");
  assert.equal(unsubscribeUrl("https://x.com", "abc", "coaching"), "https://x.com/unsubscribe?t=abc&s=coaching");
  const h = unsubscribeHeaders("https://x.com", "abc");
  assert.equal(h["List-Unsubscribe"], "<https://x.com/api/unsubscribe?t=abc>");
  assert.equal(h["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  const f = emailFooter({ kind: "coaching", unsubscribe: "U", manage: "M", address: "PO Box 1, Albany, GA" });
  assert.ok(f.includes("Unsubscribe: U") && f.at(-1)!.includes("PO Box 1"));
  assert.ok(emailFooter({ kind: "briefing", unsubscribe: null, manage: "M", address: null }).some((l) => l.includes("Reply")));
});

test("the coaching-run function carries the current preference rules (npm run build:functions)", () => {
  const lib = readFileSync(new URL("../lib/notify.ts", import.meta.url), "utf8");
  const fn = readFileSync(new URL("../supabase/functions/coaching-run/index.ts", import.meta.url), "utf8");
  assert.ok(fn.includes(lib), "coaching-run/index.ts is stale: run npm run build:functions");
});
