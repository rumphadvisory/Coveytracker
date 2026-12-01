"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { loadRecord } from "@/lib/offlineMaps";
import { setupSteps } from "@/lib/setup";
import { isHunterPlace } from "@/lib/places";

/** "Get set up" card on Home for owners and managers, until every step is done (or it's hidden). */
export default function SetupChecklist({ seasonConfirmed, onSeason }: { seasonConfirmed: boolean; onSeason: () => void }) {
  const { sb, property, courses, dogs, canManage, support } = useProperty();
  const hideKey = `ct:setup-hidden:${property.id}`;
  const [hidden, setHidden] = useState(true);
  const [teamSize, setTeamSize] = useState<number | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    try {
      setHidden(localStorage.getItem(hideKey) === "1");
    } catch {
      setHidden(false);
    }
    setOfflineSaved(!!loadRecord(property.id));
  }, [hideKey, property.id]);

  useEffect(() => {
    let live = true;
    (async () => {
      const [m, i] = await Promise.all([
        sb.from("property_members").select("id", { count: "exact", head: true }).eq("property_id", property.id),
        sb.from("property_invites").select("id", { count: "exact", head: true }).eq("property_id", property.id),
      ]);
      if (live && !m.error) setTeamSize((m.count ?? 0) + (i.error ? 0 : i.count ?? 0));
    })();
    return () => {
      live = false;
    };
  }, [sb, property.id]);

  // Support "view as" shows what the owner sees.
  if ((!canManage && !support) || hidden) return null;
  const steps = setupSteps({
    hasLocation: property.lat != null && property.lng != null,
    hasBoundary: !!property.boundary?.some((p) => p.rings?.[0]?.length),
    courses: courses.length,
    coursesOutlined: courses.filter((c) => c.boundary?.length).length,
    dogs: dogs.length,
    seasonConfirmed,
    teamSize,
    offlineSaved,
    hunter: isHunterPlace(property),
  });
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const todo = steps.filter((s) => !s.done);
  const next = todo[0];

  function hide() {
    try {
      localStorage.setItem(hideKey, "1");
    } catch {}
    setHidden(true);
  }

  return (
    <section className="card space-y-3 border-forest/40">
      <div className="flex items-center gap-2">
        <Icon name="checklist" className="text-forest" />
        <h2 className="h-section flex-1">Get set up</h2>
        <span className="text-xs font-semibold text-bark">
          {done} of {steps.length} done
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sand-dark">
        <div className="h-full rounded-full bg-forest transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="space-y-2">
        {todo.map((s) => {
          const isNext = s.id === next.id;
          const button =
            s.id === "season" ? (
              <button type="button" className={isNext ? "btn-primary min-h-0 px-3 py-1.5 text-sm" : "btn-secondary min-h-0 px-3 py-1.5 text-sm"} onClick={onSeason}>
                {s.cta}
              </button>
            ) : (
              <Link href={s.href} className={isNext ? "btn-primary min-h-0 px-3 py-1.5 text-sm" : "btn-secondary min-h-0 px-3 py-1.5 text-sm"}>
                {s.cta}
              </Link>
            );
          return (
            <li key={s.id} className={`rounded-xl border p-3 ${isNext ? "border-forest/40 bg-forest-light/40" : "border-line"}`}>
              <div className="flex items-start gap-3">
                <Icon name={s.icon} className="text-forest" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{s.title}</div>
                  {isNext && <p className="text-sm text-bark">{s.why}</p>}
                </div>
                {button}
              </div>
            </li>
          );
        })}
      </ol>
      {done > 0 && (
        <button type="button" className="text-xs font-semibold text-forest" onClick={() => setShowDone((x) => !x)}>
          {showDone ? "Hide" : "Show"} what&apos;s done ({done})
        </button>
      )}
      {showDone && (
        <ul className="space-y-1 text-sm text-bark">
          {steps
            .filter((s) => s.done)
            .map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <Icon name="check_circle" fill className="text-forest" /> {s.title}
              </li>
            ))}
        </ul>
      )}
      <button type="button" className="block text-xs text-bark underline" onClick={hide}>
        Hide this checklist
      </button>
    </section>
  );
}
