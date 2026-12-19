// Feedback after something is recorded: one short fact (what was saved) and one line about what it adds to
// the property's record. Specific numbers about the land and the birds, never "Great job!". Milestones (firsts,
// round numbers, steady weeks) stand out and are rare by construction. No exclamation points, no emoji.
import { HABITAT_KINDS } from "./habitat.ts";
import { seasonForDate } from "./seasons.ts";
import { speciesInfo } from "./species.ts";
import { weeklyStreak } from "./streak.ts";
import type { HabitatKind } from "../types/database.ts";

type Row = Record<string, unknown>;
/** What enqueue() was given (lib/outbox InsertOp / UpdateOp, loosely typed so tests stay simple). */
export type RecordedOp =
  | { kind: "insert"; table: string; row: Row }
  | { kind: "update"; table: string; ids: string[]; values: Row };

export type KudosHistory = {
  hunts: { id: string; date: string; season?: string; course_id?: string | null; coveys_pointed?: number | null; coveys_flushed_wild?: number | null }[];
  marks: { id: string; type: string; timestamp: string; season?: string; course_id?: string | null; species?: string | null }[];
  counts: { id: string; date: string; season?: string; coveys_heard?: number | null }[];
  work: { id: string; kind: HabitatKind; status: string; date: string; season?: string; acres?: number | null }[];
  dove: { id: string; date: string; season?: string; birds?: number | null }[];
};

export type Kudos = { icon: string; fact: string; line: string; milestone: boolean };

const ROUND_COVEYS = [10, 25, 50, 100, 200, 300, 500];
const ROUND_HUNTS = [5, 10, 25, 50, 75, 100];
const ACRE_MARKS = [10, 25, 50, 100, 250, 500, 1000];
const DOVE_MARKS = [50, 100, 250, 500, 1000];
const WEEK_NOTES: Record<number, string> = {
  4: "Four weeks of steady records: a month of your ground, week by week.",
  8: "Eight weeks of steady records. That's the kind of record that shows real trends.",
  12: "Twelve weeks of steady records: most of a season, week by week.",
  26: "Half a year of steady records, week by week.",
  52: "A full year of steady records. That's how real population trends show up.",
};

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ac = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString()} ac`;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const seasonOf = (r: { season?: string; date?: string; timestamp?: string }) => r.season || seasonForDate((r.date ?? r.timestamp ?? "").slice(0, 10));
/** Crossed a round number with this save: was below it before, at or above it now. */
const crossed = (marks: number[], before: number, after: number) => [...marks].reverse().find((m) => before < m && after >= m) ?? null;

/** Every date that counts toward steady weeks (the same rules as Home and the Covey map). */
function activityDates(h: KudosHistory): string[] {
  return [
    ...h.hunts.map((x) => x.date),
    ...h.marks.map((x) => x.timestamp),
    ...h.counts.map((x) => x.date),
    ...h.work.filter((w) => w.status === "done").map((w) => w.date),
    ...h.dove.map((x) => x.date),
  ];
}

/** Add the rows just saved to the history (they may or may not already be in it as pending rows). */
function withSaved(h: KudosHistory, ops: RecordedOp[]): { before: KudosHistory; after: KudosHistory } {
  const newIds = new Set(ops.flatMap((o) => (o.kind === "insert" ? [str(o.row.id)] : [])));
  const drop = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !newIds.has(x.id));
  const before: KudosHistory = { hunts: drop(h.hunts), marks: drop(h.marks), counts: drop(h.counts), work: drop(h.work), dove: drop(h.dove) };
  const after: KudosHistory = { hunts: [...before.hunts], marks: [...before.marks], counts: [...before.counts], work: [...before.work], dove: [...before.dove] };
  for (const o of ops) {
    if (o.kind === "insert") {
      const r = o.row as never;
      if (o.table === "hunts") after.hunts.push(r);
      else if (o.table === "gps_marks") after.marks.push(r);
      else if (o.table === "covey_counts") after.counts.push(r);
      else if (o.table === "habitat_work") after.work.push(r);
      else if (o.table === "dove_shoots") after.dove.push(r);
    } else if (o.table === "habitat_work") {
      // "Mark done": the jobs become done (with the date sent) in the after picture.
      after.work = after.work.map((w) => (o.ids.includes(w.id) ? { ...w, ...(o.values as Partial<typeof w>) } : w));
    }
  }
  return { before, after };
}

/** The steady-weeks line, only when this save is the first record of the week and the run is 2+ weeks. */
function weekLine(before: KudosHistory, after: KudosHistory, today: string): { line: string; milestone: boolean } | null {
  const b = weeklyStreak(activityDates(before), today);
  const a = weeklyStreak(activityDates(after), today);
  if (b.thisWeekDone || !a.thisWeekDone || a.current < 2) return null;
  const note = WEEK_NOTES[a.current];
  return note ? { line: note, milestone: true } : { line: `${a.current} weeks of steady records.`, milestone: false };
}

/**
 * The note to show after a save, or null when nothing should be said (e.g. a run's dog rows on their own).
 * `courseName` turns a course id into its name for context lines.
 */
export function kudosFor(ops: RecordedOp[], history: KudosHistory, today: string, courseName: (id: string) => string = () => ""): Kudos | null {
  if (!ops.length) return null;
  const { before, after } = withSaved(history, ops);
  const week = weekLine(before, after, today);
  const pick = (icon: string, fact: string, first: string | null, round: string | null, context: string): Kudos => {
    if (first) return { icon, fact, line: first, milestone: true };
    if (week?.milestone) return { icon, fact, line: week.line, milestone: true };
    if (round) return { icon, fact, line: round, milestone: true };
    if (week) return { icon, fact, line: `${week.line} ${context}`.trim(), milestone: false };
    return { icon, fact, line: context, milestone: false };
  };
  const ins = (table: string) => ops.find((o): o is Extract<RecordedOp, { kind: "insert" }> => o.kind === "insert" && o.table === table);

  // A hunt (Log hunt sends the hunt, its dog runs and any marks together): speak to the hunt.
  const hunt = ins("hunts");
  if (hunt) {
    const r = hunt.row;
    const season = seasonOf(r as never);
    const coveys = num(r.coveys_pointed) + num(r.coveys_flushed_wild);
    const inSeason = (h: KudosHistory) => h.hunts.filter((x) => seasonOf(x) === season);
    const n = inSeason(after).length;
    const seasonCoveys = inSeason(after).reduce((t, x) => t + num(x.coveys_pointed) + num(x.coveys_flushed_wild), 0);
    const course = str(r.course_id) ? courseName(str(r.course_id)) : "";
    const onCourse = course ? inSeason(after).filter((x) => x.course_id === r.course_id).length : 0;
    const round = crossed(ROUND_HUNTS, inSeason(before).length, n);
    return pick(
      "assignment_turned_in",
      `Hunt logged · ${plural(coveys, "covey")}`,
      before.hunts.length === 0 ? "Your first hunt on the record. Every one after it makes the season clearer." : null,
      round ? `Your ${ordinal(round)} hunt this season.` : null,
      `Hunt ${n} this season, ${plural(seasonCoveys, "covey")} found so far${course && onCourse > 1 ? ` · ${ordinal(onCourse)} on ${course}` : ""}.`,
    );
  }

  const job = ins("habitat_work");
  if (job) {
    const r = job.row;
    const kind = (str(r.kind) || "other") as HabitatKind;
    // Work logged from a dove field card: "Dove work: Fed\n50 lb milo".
    const dove = str(r.notes).startsWith("Dove work: ") ? str(r.notes).split("\n")[0].slice("Dove work: ".length) : null;
    if (dove === "Fed" || dove === "Feed all gone")
      return pick(
        dove === "Fed" ? "grain" : "check_circle",
        `${dove === "Fed" ? "Feeding" : "Feed all gone"} recorded`,
        null,
        null,
        dove === "Fed" ? "The field's card now shows it's baited until 10 days after the feed is gone." : "The field's card counts the 10 days until it's clear to hunt.",
      );
    const label = dove ?? HABITAT_KINDS[kind]?.label ?? "Habitat work";
    const planned = r.status === "planned";
    const acres = num(r.acres);
    const season = seasonOf(r as never);
    const done = (h: KudosHistory) => h.work.filter((w) => w.status === "done" && seasonOf(w) === season);
    const acresOf = (h: KudosHistory) => done(h).reduce((t, w) => t + num(w.acres), 0);
    if (planned) {
      const inPlan = after.work.filter((w) => w.status === "planned").length;
      return pick(
        "event_note",
        `${label} planned${acres ? ` · ${ac(acres)}` : ""}`,
        before.work.every((w) => w.status !== "planned") ? "The first job in your plan. Mark it done when it's finished." : null,
        null,
        `${plural(inPlan, "job")} in the plan. Each one counts toward your record when it's done.`,
      );
    }
    const first = !before.work.some((w) => w.kind === kind && w.status === "done");
    const round = crossed(ACRE_MARKS, acresOf(before), acresOf(after));
    return pick(
      HABITAT_KINDS[kind]?.icon ?? "forest",
      `${label} recorded${acres ? ` · ${ac(acres)}` : ""}`,
      first ? (kind === "burn" ? "Your first burn on the record. Next season you'll see what it did for the birds." : `Your first ${label.toLowerCase()} job on the record.`) : null,
      round ? `Past ${round.toLocaleString()} acres of habitat work this season.` : null,
      `${ac(acresOf(after))} of habitat work this season across ${plural(done(after).length, "job")}.`,
    );
  }

  const doneUpdate = ops.find((o): o is Extract<RecordedOp, { kind: "update" }> => o.kind === "update" && o.table === "habitat_work" && o.values.status === "done");
  if (doneUpdate) {
    const jobs = after.work.filter((w) => doneUpdate.ids.includes(w.id));
    const season = seasonOf((jobs[0] ?? { date: today }) as never);
    const done = (h: KudosHistory) => h.work.filter((w) => w.status === "done" && seasonOf(w) === season);
    const acresOf = (h: KudosHistory) => done(h).reduce((t, w) => t + num(w.acres), 0);
    const round = crossed(ACRE_MARKS, acresOf(before), acresOf(after));
    const label = jobs.length === 1 ? HABITAT_KINDS[jobs[0].kind]?.label ?? "Job" : "Work";
    return pick(
      "task_alt",
      `${label} marked done`,
      null,
      round ? `Past ${round.toLocaleString()} acres of habitat work this season.` : null,
      `${ac(acresOf(after))} of habitat work this season across ${plural(done(after).length, "job")}.`,
    );
  }

  const count = ins("covey_counts");
  if (count) {
    const r = count.row;
    const season = seasonOf(r as never);
    const inSeason = after.counts.filter((c) => seasonOf(c) === season);
    const heard = inSeason.reduce((t, c) => t + num(c.coveys_heard), 0);
    return pick(
      "hearing",
      `Covey count saved · ${plural(num(r.coveys_heard), "covey")} heard`,
      before.counts.length === 0 ? "Your first fall count. Next fall's count turns it into a trend." : null,
      null,
      `${plural(inSeason.length, "count")} this season, ${plural(heard, "covey")} heard in all.`,
    );
  }

  const shoot = ins("dove_shoots");
  if (shoot) {
    const r = shoot.row;
    const season = seasonOf(r as never);
    const birdsOf = (h: KudosHistory) => h.dove.filter((d) => seasonOf(d) === season).reduce((t, d) => t + num(d.birds), 0);
    const shoots = after.dove.filter((d) => seasonOf(d) === season).length;
    const round = crossed(DOVE_MARKS, birdsOf(before), birdsOf(after));
    return pick(
      "flight",
      `Dove shoot saved · ${plural(num(r.birds), "bird")}`,
      before.dove.length === 0 ? "Your first dove shoot on the record. Your fields get ranked as the shoots add up." : null,
      round ? `Past ${round.toLocaleString()} doves this season.` : null,
      `${plural(birdsOf(after), "bird")} over ${plural(shoots, "shoot")} this season.`,
    );
  }

  const mark = ins("gps_marks");
  if (mark) {
    const r = mark.row;
    const type = str(r.type);
    const season = seasonOf(r as never);
    const sameSeason = (h: KudosHistory, t: string) => h.marks.filter((m) => m.type === t && seasonOf(m) === season);
    if (type === "covey") {
      const n = sameSeason(after, "covey").length;
      const course = str(r.course_id) ? courseName(str(r.course_id)) : "";
      const onCourse = course ? sameSeason(after, "covey").filter((m) => m.course_id === r.course_id).length : 0;
      const round = crossed(ROUND_COVEYS, sameSeason(before, "covey").length, n);
      return pick(
        "my_location",
        "Covey marked",
        !before.marks.some((m) => m.type === "covey") ? "Your first covey on the map. Seasons of these show where birds hold." : null,
        round ? `Your ${ordinal(round)} covey on the map this season.` : null,
        `${plural(n, "covey", "coveys")} on the map this season${course && onCourse > 1 ? `, ${onCourse} on ${course}` : ""}.`,
      );
    }
    if (type === "sighting") {
      const sp = speciesInfo(str(r.species));
      const n = sameSeason(after, "sighting").filter((m) => m.species === r.species).length;
      return pick(
        sp.icon,
        `${sp.label} recorded`,
        !before.marks.some((m) => m.type === "sighting" && m.species === r.species) ? `The first ${sp.label.toLowerCase()} on your map.` : null,
        null,
        `${plural(n, `${sp.label.toLowerCase()} sighting`)} this season.`,
      );
    }
    if (type === "scout") {
      const n = sameSeason(after, "scout").length;
      return pick(
        "edit_note",
        "Scout note saved",
        !before.marks.some((m) => m.type === "scout") ? "Your first scout note. Notes like this build your development plan." : null,
        null,
        `${plural(n, "scout note")} this season.`,
      );
    }
    if (type === "contact") {
      const n = sameSeason(after, "contact").length;
      return pick("pets", "Dog contact marked", null, null, `${plural(n, "dog contact")} on the map this season.`);
    }
  }
  return null;
}
