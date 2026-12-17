"use client";

import { useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { NumberField } from "./ui";
import { getPosition } from "@/lib/gps";
import { ACTIVITIES, CROPS, prepLabel, prepStatus, readyText, readyWindow, scoutSummary, setupSteps, short, standCount } from "@/lib/huntAreas";
import { enqueue, insertOp, updateOp } from "@/lib/outbox";
import { seasonForDate, todayISO } from "@/lib/seasons";
import type { GpsMarkRow, HabitatWorkRow, HuntAreaRow } from "@/types/database";

const TREND = { up: "trending_up", down: "trending_down", flat: "trending_flat" } as const;

/**
 * Dove page: the club's fields at a glance. Each card shows crop and when it's ready, stands, the next prep step
 * (mark it done) and the latest scouting, with a Scout button. Before any field exists it offers the setup
 * walkthrough; until setup is complete, a strip says what's left.
 */
export default function DoveFields({
  areas,
  work,
  marks,
  onSetup,
}: {
  areas: HuntAreaRow[];
  work: HabitatWorkRow[];
  marks: GpsMarkRow[];
  onSetup: (step?: "fields" | "stands" | "crops") => void;
}) {
  const { property, canManage } = useProperty();
  const [scout, setScout] = useState<null | { area: HuntAreaRow; birds: number; activity: string; note: string; saving: boolean }>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const today = todayISO();
  const steps = setupSteps(areas);
  const next = steps.find((s) => !s.done);

  if (!areas.length)
    return (
      <section className="card space-y-3 border-2 border-forest/30">
        <h2 className="h-section flex items-center gap-2">
          <Icon name="grass" className="text-forest" /> Set up your dove fields
        </h2>
        <p className="text-sm text-bark">Three short steps, about five minutes. Then each field shows when it&apos;s ready, what work is next, and where the birds are.</p>
        <ol className="space-y-1 text-sm">
          <li>
            <strong>1. Fields:</strong> paste your field list from a spreadsheet, add them one by one, or upload a Google Earth file.
          </li>
          <li>
            <strong>2. Stands:</strong> how many guns each field holds, or numbered stand pins on the map.
          </li>
          <li>
            <strong>3. Crops &amp; prep:</strong> what&apos;s planted and when; the usual prep steps go on your work plan.
          </li>
        </ol>
        {canManage ? (
          <button type="button" className="btn-primary w-full" onClick={() => onSetup("fields")}>
            <Icon name="play_arrow" /> Start setup
          </button>
        ) : (
          <p className="text-xs text-bark">An owner or manager of {property.name} sets up the fields.</p>
        )}
      </section>
    );

  const totalAcres = areas.reduce((s, a) => s + (Number(a.acres) || 0), 0);
  const totalStands = areas.reduce((s, a) => s + standCount(a), 0);

  async function saveScout() {
    if (!scout) return;
    setScout({ ...scout, saving: true });
    const a = scout.area;
    // Where: the field's middle, else where the phone is.
    let lat = a.lat;
    let lng = a.lng;
    if (lat == null || lng == null) {
      try {
        const f = await getPosition();
        lat = f.lat;
        lng = f.lng;
      } catch {
        lat = property.lat;
        lng = property.lng;
      }
    }
    if (lat == null || lng == null) {
      setScout({ ...scout, saving: false });
      return setFlash("Couldn't place this scout: outline the field or allow location.");
    }
    const ts = new Date().toISOString();
    const activity = ACTIVITIES.find((x) => x.id === scout.activity)?.label;
    enqueue(
      property.id,
      insertOp(property.id, "gps_marks", {
        id: crypto.randomUUID(),
        property_id: property.id,
        type: "sighting",
        species: "dove",
        category: "seen",
        birds: Math.min(999, Math.max(0, Math.round(scout.birds))),
        lat,
        lng,
        accuracy: null,
        season: seasonForDate(new Date(ts)),
        timestamp: ts,
        notes: [activity, scout.note.trim()].filter(Boolean).join(" · ") || null,
        hunt_id: null,
        dog_id: null,
        course_id: null,
        area_id: a.id,
      }),
    );
    setScout(null);
    setFlash(`${scout.birds} dove${scout.birds === 1 ? "" : "s"} on ${a.name} recorded.`);
  }

  function markDone(w: HabitatWorkRow) {
    const date = w.date > today ? today : w.date;
    enqueue(property.id, updateOp(property.id, "habitat_work", [w.id], { status: "done", date, season: seasonForDate(date) }));
    setFlash(`${prepLabel(w)} marked done.`);
  }

  return (
    <section className="space-y-2">
      <div className="flex items-baseline gap-2 px-1">
        <h2 className="h-section flex-1">Dove fields</h2>
        <span className="text-xs text-bark">
          {areas.length} field{areas.length === 1 ? "" : "s"}
          {totalAcres ? ` · ${+totalAcres.toFixed(1)} ac` : ""}
          {totalStands ? ` · ${totalStands} stands` : ""}
        </span>
        {canManage && (
          <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => onSetup()}>
            <Icon name="tune" className="text-[16px]" /> Set up
          </button>
        )}
      </div>
      {next && canManage && (
        <button type="button" onClick={() => onSetup(next.key)} className="flex w-full items-center gap-2 rounded-xl border border-forest/30 bg-forest-light p-3 text-left text-sm text-forest-dark">
          <Icon name="checklist" />
          <span className="flex-1">
            Setup {steps.filter((s) => s.done).length} of {steps.length} done · Next: <strong>{next.label}</strong>
          </span>
          <Icon name="chevron_right" />
        </button>
      )}
      {flash && (
        <p className="flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-sm text-white" onClick={() => setFlash(null)}>
          <Icon name="check_circle" className="text-[18px]" /> {flash}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {areas.map((a) => {
          const win = readyWindow(a.crops, a.planted_on);
          const prep = prepStatus(work, a.id);
          const sc = scoutSummary(marks, a.id);
          const stands = standCount(a);
          return (
            <article key={a.id} className="card space-y-2 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-lg leading-tight">{a.name}</h3>
                  <div className="text-xs text-bark">
                    {[a.acres != null ? `${a.acres} ac` : null, stands ? `${stands} stand${stands === 1 ? "" : "s"}` : null, a.electric_fence ? "electric fence" : null].filter(Boolean).join(" · ") || "No details yet"}
                  </div>
                </div>
                <button type="button" className="btn-secondary min-h-0 px-3 py-1.5 text-sm" onClick={() => setScout({ area: a, birds: 0, activity: "feeding", note: "", saving: false })}>
                  <Icon name="visibility" className="text-[18px]" /> Scout
                </button>
              </div>
              {a.crops.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {a.crops.map((c) => (
                    <span key={c} className="pill">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: CROPS[c as keyof typeof CROPS]?.color ?? "#999" }} />
                      {CROPS[c as keyof typeof CROPS]?.label ?? c}
                    </span>
                  ))}
                  {a.planted_on && <span className="text-bark">planted {short(a.planted_on)}</span>}
                  {win && <span className="font-semibold text-forest-dark">· {readyText(win, today)}</span>}
                </div>
              )}
              {prep.next ? (
                <div className="flex items-center gap-2 rounded-lg bg-sand px-2 py-1.5 text-xs">
                  <Icon name="event_upcoming" className="text-[16px] text-bark" />
                  <span className="flex-1">
                    Next: <strong>{prepLabel(prep.next)}</strong> {short(prep.next.date)}
                    <span className="text-bark"> · {prep.done}/{prep.total} done</span>
                  </span>
                  <button type="button" className="font-semibold text-forest underline" onClick={() => markDone(prep.next!)}>
                    Done
                  </button>
                </div>
              ) : prep.total > 0 ? (
                <div className="text-xs text-forest-dark">
                  <Icon name="check_circle" className="mr-1 align-middle text-[16px]" />
                  Prep done ({prep.total} steps)
                </div>
              ) : null}
              <div className="flex items-center gap-1.5 text-xs text-bark">
                <Icon name="flutter_dash" className="text-[16px]" />
                {sc.last ? (
                  <span>
                    <strong className="text-ink">{sc.last.birds ?? 0} doves</strong> {sc.last.notes ? `· ${sc.last.notes.split(" · ")[0]} ` : ""}· {short(sc.last.timestamp.slice(0, 10))}
                    {sc.trend && <Icon name={TREND[sc.trend]} className={`ml-1 align-middle text-[16px] ${sc.trend === "up" ? "text-forest" : sc.trend === "down" ? "text-amber-700" : ""}`} />}
                    {sc.list.length > 1 && <span> · {sc.list.length} scouts</span>}
                  </span>
                ) : (
                  <span>Not scouted yet</span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {scout && (
        <div className="fixed inset-0 z-[1100] flex items-end bg-black/40" onClick={() => setScout(null)}>
          <div className="w-full space-y-3 rounded-t-3xl bg-white p-5" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center">
              <h2 className="h-section">Scout {scout.area.name}</h2>
              <button className="ml-auto p-1 text-bark" onClick={() => setScout(null)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <NumberField label="Doves seen" value={scout.birds} onChange={(n) => setScout({ ...scout, birds: Math.max(0, Math.round(n)) })} />
            <div className="flex flex-wrap gap-2">
              {ACTIVITIES.map((x) => (
                <button key={x.id} type="button" className={`chip ${scout.activity === x.id ? "chip-on" : ""}`} onClick={() => setScout({ ...scout, activity: x.id })}>
                  {x.label}
                </button>
              ))}
            </div>
            <input className="input" placeholder="Notes (optional): where on the field, time of day…" value={scout.note} onChange={(e) => setScout({ ...scout, note: e.target.value })} aria-label="Notes" />
            <button type="button" className="btn-primary h-12 w-full" disabled={scout.saving} onClick={saveScout}>
              <Icon name="check" /> Save scout
            </button>
            <p className="text-center text-xs text-bark">Saves on this phone and uploads when there&apos;s signal.</p>
          </div>
        </div>
      )}
    </section>
  );
}
