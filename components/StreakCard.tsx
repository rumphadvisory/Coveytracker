"use client";

import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { streakMessage, weekStart, weeklyStreak, type WeekStatus } from "@/lib/streak";
import { todayISO } from "@/lib/seasons";

const DOT: Record<WeekStatus, string> = {
  done: "bg-forest",
  rest: "bg-forest/35",
  missed: "bg-line",
  open: "bg-transparent ring-1 ring-inset ring-forest/50",
};
const LABEL: Record<WeekStatus, string> = { done: "Logged", rest: "Rest week", missed: "Nothing logged", open: "This week" };

const NOTES: Record<number, string> = {
  4: "A month without a gap. Your covey picture is getting clearer.",
  8: "Two months in a row. Trends on your ground are starting to show.",
  12: "Most of a season recorded week by week.",
  26: "Half a year without a gap.",
  52: "A full year, every week. That's how real population trends show up.",
};

/**
 * A quiet line at the top of the Conserve section: weeks in a row with anything logged on the
 * property (everyone's entries count). Framed around better records for the birds, not a game.
 */
export default function StreakCard({ dates }: { dates: (string | null | undefined)[] }) {
  const { property } = useProperty();
  const today = todayISO();
  const s = useMemo(() => weeklyStreak(dates, today), [dates, today]);
  const noteKey = s.reached ? `coveytracker:streak-cheer:${property.id}:${s.reached}:${weekStart(today)}` : null;
  const [note, setNote] = useState(false);
  useEffect(() => {
    if (!noteKey) return setNote(false);
    try {
      setNote(localStorage.getItem(noteKey) !== "1");
    } catch {
      setNote(true);
    }
  }, [noteKey]);
  const dismiss = () => {
    setNote(false);
    try {
      if (noteKey) localStorage.setItem(noteKey, "1");
    } catch {}
  };

  return (
    <section className="rounded-xl border border-line bg-white/60 px-3 py-2 text-sm" aria-label="Weeks of steady records">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Icon name="eco" className="text-[18px] text-forest" />
        <span className="font-semibold text-ink">
          {s.current ? `${s.current} week${s.current === 1 ? "" : "s"} of steady records` : "Weekly records"}
        </span>
        <span className="flex items-center gap-1" role="list" aria-label="Last 8 weeks">
          {s.recent.map((w) => (
            <span
              key={w.start}
              role="listitem"
              title={`Week of ${w.start}: ${LABEL[w.status]}`}
              aria-label={`Week of ${w.start}: ${LABEL[w.status]}`}
              className={`h-2 w-2 rounded-full ${DOT[w.status]}`}
            />
          ))}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-bark">
        {streakMessage(s)}
        {s.current > 0 && ` ${s.restsLeft} rest week${s.restsLeft === 1 ? "" : "s"} left this season.`}
      </p>
      {note && s.reached && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-forest-dark" role="status">
          <span className="flex-1">{NOTES[s.reached]}</span>
          <button type="button" className="font-semibold text-bark" onClick={dismiss} aria-label="Dismiss">
            <Icon name="close" className="text-[14px]" />
          </button>
        </p>
      )}
    </section>
  );
}
