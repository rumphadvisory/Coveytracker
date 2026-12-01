// The property Home page's planning logic: where we are in the year (season countdown, management
// calendar) and the next things worth doing, from the date, the forecast and the property's data.
// Pure functions; the calendar windows follow Southeast plantation practice.
import { bestMornings, type DayForecast } from "./weather.ts";
import { findHotspots, isNoteCategory } from "./scouting.ts";
import type { Report } from "./report.ts";
import type { CourseRow, GpsMarkRow } from "../types/database";

const DAY = 86_400_000;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const days = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY);
const weekday = (s: string) => parse(s).toLocaleDateString("en-US", { weekday: "long" });
const shortDate = (s: string) => parse(s).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export type Phase = "preseason" | "season" | "postseason";

export interface SeasonStatus {
  phase: Phase;
  start: string;
  end: string;
  /** Days until opening (preseason), left (season) or since closing (postseason). */
  days: number;
  dayOf: number | null;
  length: number;
}

export function seasonStatus(today: string, start: string, end: string): SeasonStatus {
  const length = days(start, end) + 1;
  if (today < start) return { phase: "preseason", start, end, days: days(today, start), dayOf: null, length };
  if (today > end) return { phase: "postseason", start, end, days: days(end, today), dayOf: null, length };
  return { phase: "season", start, end, days: days(today, end), dayOf: days(start, today) + 1, length };
}

export interface CalendarItem {
  id: string;
  icon: string;
  title: string;
  detail: string;
  /** Months it applies (1–12). */
  months: number[];
  href?: string;
}

/** The management year on a Southeast quail property. */
export const CALENDAR: CalendarItem[] = [
  {
    id: "counts",
    icon: "hearing",
    title: "Fall covey counts",
    detail: "Listen at dawn from fixed points for covey calls, mid-October through November. Sets the population and harvest budget.",
    months: [10, 11],
    href: "/counts",
  },
  {
    id: "harvest",
    icon: "speed",
    title: "Pace the harvest",
    detail: "Rotate courses, rest the ones near budget, and watch wild-flush rates for pressured birds.",
    months: [11, 12, 1, 2],
    href: "/harvest",
  },
  {
    id: "burn",
    icon: "local_fire_department",
    title: "Prescribed burning",
    detail: "Burn in a patchwork, often about half the uplands a year, leaving unburned cover near every burned block.",
    months: [1, 2, 3, 4],
  },
  {
    id: "review",
    icon: "summarize",
    title: "Season review",
    detail: "Send the season report, compare with past years, and set next year's harvest rate and habitat priorities.",
    months: [3],
    href: "/report",
  },
  {
    id: "predators",
    icon: "pest_control",
    title: "Nest-predator control",
    detail: "Trap raccoons, opossums and other nest predators ahead of and through nesting season.",
    months: [2, 3, 4, 5, 6],
  },
  {
    id: "spring",
    icon: "agriculture",
    title: "Disk and plant",
    detail: "Light disking and food strips create bare ground, insects and seed for broods.",
    months: [3, 4, 5],
  },
  {
    id: "whistle",
    icon: "campaign",
    title: "Spring whistle counts",
    detail: "Count calling bobwhite cocks at dawn as a breeding-population index.",
    months: [5, 6],
  },
  {
    id: "brood",
    icon: "grass",
    title: "Brood habitat",
    detail: "Keep weedy, open ground near cover; mow or disk firebreaks around nesting areas carefully.",
    months: [5, 6, 7, 8],
  },
  {
    id: "hardwood",
    icon: "park",
    title: "Hardwood and brush control",
    detail: "Thin encroaching hardwoods and brush (mechanical or herbicide) so groundcover can come back.",
    months: [6, 7, 8, 9],
  },
  {
    id: "dogs",
    icon: "pets",
    title: "Condition dogs and scout",
    detail: "Get dogs fit before the season and scout to see where coveys are settling in.",
    months: [8, 9, 10],
    href: "/scout",
  },
];

export function calendarNow(today: string): CalendarItem[] {
  const m = parse(today).getMonth() + 1;
  return CALENDAR.filter((c) => c.months.includes(m));
}

export function calendarNext(today: string): CalendarItem[] {
  const m = (parse(today).getMonth() + 1) % 12 + 1;
  const now = new Set(calendarNow(today).map((c) => c.id));
  return CALENDAR.filter((c) => c.months.includes(m) && !now.has(c.id));
}

export interface Action {
  id: string;
  icon: string;
  title: string;
  detail: string;
  href?: string;
  tone: "go" | "watch" | "info";
}

export interface ActionInput {
  today: string;
  status: SeasonStatus;
  seasonConfirmed: boolean;
  forecast: DayForecast[] | null;
  report: Report | null;
  countsThisSeason: number;
  marks: GpsMarkRow[];
  courses: CourseRow[];
  center: { lat: number; lng: number };
  /** Public land or a lease: no land-management actions (counts, harvest budget, burns, course drawing). */
  hunter?: boolean;
}

/** Actions about managing the land, left out on hunter places. */
export const LAND_ACTIONS = ["counts", "harvest", "courses", "burn", "predator"];

/** The most useful next steps, most important first. */
export function nextActions(i: ActionInput): Action[] {
  const out: Action[] = [];
  const { status, report } = i;
  const month = parse(i.today).getMonth() + 1;

  if (status.phase === "season") {
    const best = i.forecast ? bestMornings(i.forecast.filter((d) => d.date >= i.today)) : [];
    const roomy = report?.outlook.find((o) => o.startsWith("Hunt next:"));
    if (best.length) {
      const b = best[0];
      out.push({
        id: "hunt",
        icon: "event_available",
        title: `Best morning to hunt: ${b.date === i.today ? "today" : weekday(b.date)}`,
        detail: `${b.scent.rating} scenting (${b.morning.temperature}°F, ${b.morning.humidity}% humidity, wind ${b.morning.windSpeed} mph).${roomy ? ` ${roomy}` : ""}`,
        href: "/field",
        tone: "go",
      });
    } else if (roomy) {
      out.push({ id: "hunt", icon: "event_available", title: "Next hunt", detail: roomy, href: "/field", tone: "go" });
    }
    const over = report?.outlook.find((o) => /over its harvest budget|before the season ends/.test(o));
    if (over) out.push({ id: "harvest", icon: "speed", title: "Watch the harvest", detail: over, href: "/harvest", tone: "watch" });
    if (report && report.seasonKpis[0].value === 0)
      out.push({ id: "first", icon: "flag", title: "Log your first hunt", detail: "Start a hunt in Field Mode, or log one after the fact.", href: "/field", tone: "info" });
  }

  if (i.countsThisSeason === 0 && (month === 10 || month === 11 || (status.phase === "season" && status.dayOf != null && status.dayOf <= 30)))
    out.push({
      id: "counts",
      icon: "hearing",
      title: "No fall covey counts yet",
      detail: "Listen at dawn from a few points on each course. Counts set the population and each course's harvest budget.",
      href: "/counts",
      tone: "watch",
    });

  if (status.phase === "preseason")
    out.push({
      id: "opener",
      icon: "event",
      title: status.days <= 1 ? "Season opens tomorrow" : `Season opens in ${status.days} days`,
      detail: `Opening ${shortDate(status.start)}. Check dogs, courses and team access, and save offline maps.`,
      href: "/map",
      tone: "info",
    });

  if (status.phase === "postseason" && status.days <= 45)
    out.push({
      id: "wrap",
      icon: "summarize",
      title: "Wrap up the season",
      detail: "Send the season report to the owners and compare it with past years.",
      href: "/report",
      tone: "go",
    });

  // From scouting and the map.
  const coveys = i.marks.filter((m) => m.type === "covey");
  const notes = i.marks.filter((m) => m.type === "scout");
  const { hotspots } = findHotspots(coveys, i.center, i.courses);
  const loose = hotspots.filter((h) => !h.course);
  if (loose.length)
    out.push({
      id: "courses",
      icon: "polyline",
      title: `${loose.length} covey hotspot${loose.length === 1 ? "" : "s"} without a course`,
      detail: "Draw course outlines around where the coveys are, so hunts and stats line up with the birds.",
      href: "/boundaries",
      tone: "info",
    });
  const count = (cat: string) => notes.filter((n) => (isNoteCategory(n.category) ? n.category : "other") === cat).length;
  if ([1, 2, 3, 4].includes(month) && count("burn"))
    out.push({ id: "burn", icon: "local_fire_department", title: "Burn season", detail: `${count("burn")} spot${count("burn") === 1 ? "" : "s"} marked "needs burning" in Scout. Plan them into this year's burns.`, href: "/scout", tone: "info" });
  if ([2, 3, 4, 5, 6].includes(month) && count("predator"))
    out.push({ id: "predator", icon: "pest_control", title: "Nest-predator control", detail: `${count("predator")} spot${count("predator") === 1 ? "" : "s"} with predator sign. Trap ahead of nesting season.`, href: "/scout", tone: "info" });

  if (!i.seasonConfirmed)
    out.push({ id: "season", icon: "event_note", title: "Confirm your season dates", detail: "Check the suggested dates against your state's regulations, or set preserve dates.", href: "/manage#season", tone: "info" });

  return i.hunter ? out.filter((a) => !LAND_ACTIONS.includes(a.id)) : out;
}
