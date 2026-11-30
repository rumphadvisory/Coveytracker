// Weekly streak: weeks in a row with something logged on the property (a hunt, covey, dog contact,
// scout note, covey count or finished habitat job). One simple rule, like Duolingo's "one lesson a
// day", but weekly because plantation work runs on weekends and seasons, not daily sessions.
// Weeks run Monday–Sunday so a weekend hunt counts for its week. Two rest weeks per season (Aug–Jul)
// are used automatically to cover a missed week, so one busy or rained-out week doesn't end it.
// Pure so it can be tested.

import { localDateISO, parseLocalDate, seasonForDate } from "./seasons.ts";

export const REST_WEEKS_PER_SEASON = 2;
export const MILESTONES = [4, 8, 12, 26, 52] as const;

export type WeekStatus = "done" | "rest" | "missed" | "open";

export interface StreakWeek {
  /** Monday of the week, YYYY-MM-DD. */
  start: string;
  status: WeekStatus;
}

export interface Streak {
  /** Weeks with activity in the current run (rest weeks keep it alive but don't add). */
  current: number;
  best: number;
  thisWeekDone: boolean;
  /** A streak of 2+ weeks with nothing logged yet this week. */
  atRisk: boolean;
  restsLeft: number;
  /** Most recent weeks, oldest first, ending with this week. */
  recent: StreakWeek[];
  /** The next milestone to reach, if any. */
  next: number | null;
  /** A milestone reached this week (for a one-time celebration). */
  reached: number | null;
}

/** Monday (YYYY-MM-DD) of the week containing a date. */
export function weekStart(dateISO: string): string {
  const d = parseLocalDate(dateISO);
  const back = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - back);
  return localDateISO(d);
}

function addWeeks(mondayISO: string, n: number): string {
  const d = parseLocalDate(mondayISO);
  d.setDate(d.getDate() + n * 7);
  return localDateISO(d);
}

/**
 * Work out the streak from the dates things were logged (any order, duplicates fine; ISO dates or
 * timestamps). `today` is the device's local date.
 */
export function weeklyStreak(dates: (string | null | undefined)[], today: string, recentCount = 8): Streak {
  const active = new Set<string>();
  for (const d of dates) if (d && d.slice(0, 10) <= today) active.add(weekStart(d.slice(0, 10)));
  const thisWeek = weekStart(today);
  const thisWeekDone = active.has(thisWeek);
  const statuses = new Map<string, WeekStatus>();
  let current = 0;
  let best = 0;
  const restsUsed = new Map<string, number>(); // season → rest weeks used
  let reached: number | null = null;

  const first = [...active].sort()[0];
  if (first) {
    for (let w = first; w < thisWeek; w = addWeeks(w, 1)) {
      if (active.has(w)) {
        current += 1;
        statuses.set(w, "done");
      } else if (current > 0) {
        const season = seasonForDate(w);
        const used = restsUsed.get(season) ?? 0;
        if (used < REST_WEEKS_PER_SEASON) {
          restsUsed.set(season, used + 1);
          statuses.set(w, "rest");
        } else {
          current = 0;
          statuses.set(w, "missed");
        }
      } else statuses.set(w, "missed");
      best = Math.max(best, current);
    }
    // This week only adds; an empty week so far doesn't break anything yet.
    if (thisWeekDone) {
      current += 1;
      if ((MILESTONES as readonly number[]).includes(current)) reached = current;
    }
    best = Math.max(best, current);
  }
  statuses.set(thisWeek, thisWeekDone ? "done" : "open");

  const recent: StreakWeek[] = [];
  for (let i = recentCount - 1; i >= 0; i--) {
    const start = addWeeks(thisWeek, -i);
    recent.push({ start, status: statuses.get(start) ?? "missed" });
  }
  const restsLeft = REST_WEEKS_PER_SEASON - (restsUsed.get(seasonForDate(today)) ?? 0);
  return {
    current,
    best,
    thisWeekDone,
    atRisk: current >= 2 && !thisWeekDone,
    restsLeft: Math.max(0, restsLeft),
    recent,
    next: MILESTONES.find((m) => m > current) ?? null,
    reached,
  };
}

/** What the card says under the number. */
export function streakMessage(s: Streak): string {
  if (s.current === 0 && !s.thisWeekDone)
    return "Log anything this week (a hunt, a covey, a scout note, a count or a habitat job) to start a streak.";
  if (s.thisWeekDone)
    return s.next ? `Logged this week. ${s.next - s.current} more week${s.next - s.current === 1 ? "" : "s"} to ${s.next}.` : "Logged this week. Keep it going.";
  return `Log anything this week to make it ${s.current + 1}.${s.restsLeft ? "" : " No rest weeks left this season."}`;
}
