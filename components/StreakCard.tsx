"use client";

import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { MILESTONES, streakMessage, weekStart, weeklyStreak, type WeekStatus } from "@/lib/streak";
import { todayISO } from "@/lib/seasons";

const DOT: Record<WeekStatus, string> = {
  done: "bg-covey border-covey",
  rest: "bg-sky-200 border-sky-400",
  missed: "bg-transparent border-line",
  open: "bg-transparent border-covey border-dashed",
};
const LABEL: Record<WeekStatus, string> = { done: "Logged", rest: "Rest week", missed: "Nothing logged", open: "This week" };

const CHEERS: Record<number, string> = {
  4: "A month without missing a week. The habit is forming.",
  8: "Two months straight. Your records are getting genuinely useful.",
  12: "Twelve weeks: most of a season recorded week by week.",
  26: "Half a year without a gap.",
  52: "A full year, every week. That's how you see real population trends.",
};

/**
 * The property's weekly streak on Home: weeks in a row with anything logged. Everyone's entries
 * count, because the records belong to the land. Celebrates 4, 8, 12, 26 and 52 weeks once each.
 */
export default function StreakCard({ dates }: { dates: (string | null | undefined)[] }) {
  const { property } = useProperty();
  const today = todayISO();
  const s = useMemo(() => weeklyStreak(dates, today), [dates, today]);
  const cheerKey = s.reached ? `coveytracker:streak-cheer:${property.id}:${s.reached}:${weekStart(today)}` : null;
  const [cheer, setCheer] = useState(false);
  useEffect(() => {
    if (!cheerKey) return setCheer(false);
    try {
      setCheer(localStorage.getItem(cheerKey) !== "1");
    } catch {
      setCheer(true);
    }
  }, [cheerKey]);
  const dismiss = () => {
    setCheer(false);
    try {
      if (cheerKey) localStorage.setItem(cheerKey, "1");
    } catch {}
  };

  return (
    <section className={`card space-y-2 ${cheer ? "border-2 border-covey" : ""} ${s.atRisk ? "border-amber-300 bg-amber-50/60" : ""}`} aria-label="Weekly streak">
      <div className="flex items-center gap-3">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${s.current ? "bg-covey/15 text-covey" : "bg-sand text-bark"}`}>
          <Icon name="local_fire_department" className={`text-[30px] ${cheer ? "animate-bounce motion-reduce:animate-none" : ""}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-display text-xl leading-tight">
            {s.current ? `${s.current}-week streak` : "Start a streak"}
            {s.best > s.current && <span className="ml-2 align-middle text-xs font-normal text-bark">best {s.best}</span>}
          </div>
          <p className="text-sm text-bark">{streakMessage(s)}</p>
        </div>
      </div>
      <div className="flex items-center gap-1.5" role="list" aria-label="Last 8 weeks">
        {s.recent.map((w) => (
          <span
            key={w.start}
            role="listitem"
            title={`Week of ${w.start}: ${LABEL[w.status]}`}
            aria-label={`Week of ${w.start}: ${LABEL[w.status]}`}
            className={`h-3 flex-1 rounded-full border-2 ${DOT[w.status]}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-bark">
        <span>Last 8 weeks{s.recent.some((w) => w.status === "rest") ? " · blue = rest week" : ""}</span>
        <span>
          {s.restsLeft} rest week{s.restsLeft === 1 ? "" : "s"} left this season
        </span>
      </div>
      {cheer && s.reached && (
        <div className="flex items-start gap-2 rounded-xl bg-covey/10 p-3 text-sm" role="status">
          <Icon name="celebration" className="text-covey" />
          <p className="flex-1">
            <strong>{s.reached} weeks in a row!</strong> {CHEERS[s.reached]}
            {s.reached !== MILESTONES[MILESTONES.length - 1] && s.next ? ` Next up: ${s.next}.` : ""}
          </p>
          <button type="button" className="text-xs font-semibold text-bark underline" onClick={dismiss}>
            Nice
          </button>
        </div>
      )}
    </section>
  );
}
