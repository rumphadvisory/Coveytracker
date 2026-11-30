import { test } from "node:test";
import assert from "node:assert/strict";
import { streakMessage, weekStart, weeklyStreak } from "../lib/streak.ts";

// 2027-01-21 is a Thursday; its week starts Monday 2027-01-18.
const today = "2027-01-21";
const mondays = (n: number, from = "2027-01-18") => {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00`);
  for (let i = 0; i < n; i++) {
    const x = new Date(d);
    x.setDate(d.getDate() - 7 * i);
    out.push(x.toISOString().slice(0, 10));
  }
  return out;
};

test("weeks start on Monday; a Sunday hunt counts for that week", () => {
  assert.equal(weekStart("2027-01-21"), "2027-01-18");
  assert.equal(weekStart("2027-01-24"), "2027-01-18"); // Sunday
  assert.equal(weekStart("2027-01-18"), "2027-01-18");
});

test("consecutive weeks build the streak; this week counts once logged", () => {
  const s = weeklyStreak([...mondays(6).slice(1), "2027-01-19"], today);
  assert.equal(s.current, 6);
  assert.equal(s.thisWeekDone, true);
  assert.equal(s.atRisk, false);
  assert.equal(s.next, 8);
});

test("an empty week so far doesn't break the streak, but puts it at risk", () => {
  const s = weeklyStreak(mondays(5).slice(1), today); // last 4 weeks, nothing this week
  assert.equal(s.current, 4);
  assert.equal(s.thisWeekDone, false);
  assert.equal(s.atRisk, true);
  assert.equal(s.recent.at(-1)?.status, "open");
  assert.match(streakMessage(s), /Nothing logged yet this week/);
});

test("rest weeks cover up to two missed weeks a season, then the streak resets", () => {
  const weeks = mondays(8); // 2027-01-18 back to 2026-11-30
  const oneGap = weeklyStreak(weeks.filter((_, i) => i !== 3), today);
  assert.equal(oneGap.current, 7); // 8 weeks, one rested
  assert.equal(oneGap.restsLeft, 1);
  assert.equal(oneGap.recent.filter((w) => w.status === "rest").length, 1);
  const threeGaps = weeklyStreak(weeks.filter((_, i) => ![2, 4, 6].includes(i)), today);
  assert.equal(threeGaps.restsLeft, 0);
  assert.equal(threeGaps.current, 2); // third gap ended the run; two weeks since
  assert.ok(threeGaps.best >= 3);
});

test("milestones are flagged in the week they're reached", () => {
  const s = weeklyStreak(mondays(4), today);
  assert.equal(s.current, 4);
  assert.equal(s.reached, 4);
  assert.equal(weeklyStreak(mondays(5), today).reached, null);
});

test("nothing logged: no streak, an invitation to start", () => {
  const s = weeklyStreak([], today);
  assert.equal(s.current, 0);
  assert.equal(s.recent.length, 8);
  assert.match(streakMessage(s), /start a week-by-week record/);
});

test("future-dated entries are ignored", () => {
  assert.equal(weeklyStreak(["2027-02-01"], today).current, 0);
});
