// Beta tester offer: testers who complete setup and then log hunt or conservation activity every week or
// every other week for two months keep every feature of CoveyTracker for good. Pure so it can be tested.
//
// "Two months" = a run of at least 8 calendar weeks (Monday–Sunday, like the weekly record) from the first
// active week to the last, with no more than one empty week between active weeks. Activity = a hunt, a
// covey or contact mark, a scout note, a covey count or a finished habitat job (any team member's).

import { weekStart } from "./streak.ts";

export const OFFER_WEEKS = 8;
/** Setup steps that count; inviting a team and saving offline maps are optional. */
export const OFFER_SETUP_SKIP = ["team", "offline"];

const DAY = 86_400_000;
const weeksBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / (7 * DAY));

export interface OfferProgress {
  /** Longest qualifying run so far, in weeks. */
  best: number;
  /** The run still going (last activity this week or last week), in weeks; 0 if it has lapsed. */
  current: number;
  /** The activity part of the offer is met. */
  activityMet: boolean;
}

export function offerProgress(
  dates: (string | null | undefined)[],
  today: string,
): OfferProgress {
  const weeks = [
    ...new Set(
      dates
        .filter((d): d is string => !!d && d.slice(0, 10) <= today)
        .map((d) => weekStart(d.slice(0, 10))),
    ),
  ].sort();
  let best = 0;
  let runStart: string | null = null;
  let prev: string | null = null;
  for (const w of weeks) {
    if (!prev || weeksBetween(prev, w) > 2) runStart = w;
    prev = w;
    best = Math.max(best, weeksBetween(runStart!, w) + 1);
  }
  const thisWeek = weekStart(today);
  const live =
    prev && runStart && weeksBetween(prev, thisWeek) <= 2
      ? weeksBetween(runStart, prev) + 1
      : 0;
  return { best, current: live, activityMet: best >= OFFER_WEEKS };
}

/** Qualified for the offer: setup complete and the activity run met. */
export function offerQualified(
  setupComplete: boolean,
  p: OfferProgress,
): boolean {
  return setupComplete && p.activityMet;
}
