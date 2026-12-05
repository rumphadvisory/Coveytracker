"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useProperty } from "@/components/PropertyProvider";
import { useCounts, useDoveShoots, useHabitat, useMarks } from "@/components/useCounts";
import { useHunts } from "@/components/useHunts";
import { ALL } from "@/lib/data";
import { kudosFor, type Kudos, type KudosHistory, type RecordedOp } from "@/lib/kudos";
import { RECORDED_EVENT } from "@/lib/outbox";
import { todayISO } from "@/lib/seasons";

type Recorded = { propertyId: string; ops: RecordedOp[] };

/**
 * After anything is recorded (every save goes through the outbox), a short note at the bottom of the screen:
 * what was saved and what it adds to the record (lib/kudos.ts). One note per save, gone in a few seconds,
 * tap to dismiss. Quiet in Field Mode, where marks come one after another; the logged hunt gets the note.
 */
export default function KudosHost() {
  const { property } = useProperty();
  const pathname = usePathname();
  const [saved, setSaved] = useState<{ ops: RecordedOp[]; at: number } | null>(null);
  const path = useRef(pathname);
  path.current = pathname;

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Recorded>).detail;
      if (!d || d.propertyId !== property.id) return;
      if (path.current?.startsWith("/field") && d.ops.every((o) => o.table === "gps_marks")) return;
      setSaved({ ops: d.ops, at: Date.now() });
    };
    window.addEventListener(RECORDED_EVENT, on);
    return () => window.removeEventListener(RECORDED_EVENT, on);
  }, [property.id]);

  return saved ? <KudosNote key={saved.at} ops={saved.ops} onDone={() => setSaved(null)} /> : null;
}

/** Mounted only while a note is due, so the history hooks don't load on every page. */
function KudosNote({ ops, onDone }: { ops: RecordedOp[]; onDone: () => void }) {
  const { courseName } = useProperty();
  const { hunts } = useHunts(ALL);
  const { counts } = useCounts(ALL);
  const { marks } = useMarks(ALL);
  const { work } = useHabitat();
  const { shoots } = useDoveShoots();
  const [waited, setWaited] = useState(false);
  const [note, setNote] = useState<Kudos | null>(null);
  const [shown, setShown] = useState(false);
  const decided = useRef(false);
  const ready = !!(hunts && counts && marks && work && shoots);

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 2500);
    return () => clearTimeout(t);
  }, []);

  const history = useMemo<KudosHistory | null>(
    () =>
      ready
        ? { hunts: hunts ?? [], counts: counts ?? [], marks: marks ?? [], work: (work ?? []) as KudosHistory["work"], dove: shoots ?? [] }
        : null,
    [ready, hunts, counts, marks, work, shoots],
  );

  useEffect(() => {
    if (decided.current || (!history && !waited)) return;
    decided.current = true;
    const today = todayISO();
    let k: Kudos | null;
    if (history) k = kudosFor(ops, history, today, courseName);
    else {
      // The record isn't on this phone yet (first load with no signal): say what was saved, claim nothing else.
      const bare = kudosFor(ops, { hunts: [], counts: [], marks: [], work: [], dove: [] }, today, courseName);
      k = bare && { ...bare, milestone: false, line: navigator.onLine ? "Saved." : "Saved on this phone. It uploads when you're back in range." };
    }
    if (!k) return onDone();
    setNote(k);
    requestAnimationFrame(() => setShown(true));
  }, [history, waited, ops, courseName, onDone]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setShown(false), note.milestone ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (note && !shown) {
      const t = setTimeout(onDone, 300);
      return () => clearTimeout(t);
    }
  }, [note, shown, onDone]);

  if (!note) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[1100] flex justify-center px-4 md:bottom-6 print:hidden" aria-live="polite">
      <button
        type="button"
        onClick={() => setShown(false)}
        className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-white p-3 text-left shadow-lg transition duration-300 motion-reduce:transition-none ${
          note.milestone ? "border-[#d9c48a]" : "border-line"
        } ${shown ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}
        aria-label={`${note.fact}. ${note.line} Tap to dismiss.`}
      >
        <span
          className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${note.milestone ? "bg-[#f3ead0] text-[#7a5b12]" : "bg-forest-light text-forest-dark"}`}
        >
          <Icon name={note.milestone ? "workspace_premium" : note.icon} className="text-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-forest-dark">{note.fact}</span>
          <span className="mt-0.5 block text-sm leading-snug text-ink">{note.line}</span>
        </span>
      </button>
    </div>
  );
}
