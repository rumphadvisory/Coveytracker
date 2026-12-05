"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import type { ExtraPoint, MapArea } from "@/components/MapView";
import { useProperty } from "@/components/PropertyProvider";
import { Empty, ErrorNote, Loading, OfflineNote, PageHeader, SeasonSelect } from "@/components/ui";
import { useHabitat } from "@/components/useCounts";
import { formatAcres, propertyAreas } from "@/lib/areas";
import { errorMessage, type Pending } from "@/lib/data";
import { totalAcres } from "@/lib/geo";
import { HABITAT_KINDS, KIND_ORDER, burnUnits, burnedShare, courseAt, plannedWork, seasonTotals, workAcres, workPoint } from "@/lib/habitat";
import { enqueue, insertOp, removeQueuedRow, SYNCED_EVENT, updateOp } from "@/lib/outbox";
import { type Fix, watchPosition } from "@/lib/gps";
import { farmParcels } from "@/lib/parcels";
import { currentSeason, formatDate, seasonForDate, todayISO } from "@/lib/seasons";
import { FT, acceptFix, accuracyLabel, bufferLine, pathLength, simplifyPath } from "@/lib/walk";
import type { BoundaryShape, HabitatKind, HabitatWorkRow } from "@/types/database";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />,
});

/** Where the work happened: drawn on the map, walked as a strip, a whole course or parcel, or no outline. */
type Where = "draw" | "walk" | "none" | `course:${string}` | `parcel:${string}`;

const blank = () => ({
  kind: "burn" as HabitatKind,
  status: "done" as "done" | "planned",
  date: todayISO(),
  where: "none" as Where,
  acres: "",
  width: "20",
  notes: "",
});

const WIDTHS = [10, 20, 30, 40];
const feet = (m: number) => `${Math.round(m / FT).toLocaleString()} ft`;

export default function HabitatPage() {
  const { sb, property, courses, courseName, dogName, canManage, user } = useProperty();
  const [season, setSeason] = useState(currentSeason());
  const { work, error: loadError, offline } = useHabitat();
  const [form, setForm] = useState(blank);
  const [draft, setDraft] = useState<[number, number][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const today = todayISO();

  // Walking a strip end to end (disc strip, mowed lane, firebreak): the path, then a width makes it an area.
  const [line, setLine] = useState<[number, number][]>([]);
  const [walking, setWalking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [liveFix, setLiveFix] = useState<Fix | null>(null);
  const [awake, setAwake] = useState<boolean | null>(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const stopWatch = useRef<(() => void) | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);
  const widthM = Math.max(0, Number(form.width) || 0) * FT;
  const lineM = pathLength(line);

  async function keepAwake() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (!wl) return setAwake(false);
      wakeLock.current = await wl.request("screen");
      setAwake(true);
    } catch {
      setAwake(false);
    }
  }
  function stopWalking() {
    stopWatch.current?.();
    stopWatch.current = null;
    wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
    setWalking(false);
    setPaused(false);
    setLiveFix(null);
  }
  useEffect(() => {
    if (!walking) return;
    const onVis = () => document.visibilityState === "visible" && !wakeLock.current && keepAwake();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [walking]);
  useEffect(() => () => stopWalking(), []); // leaving the page stops GPS

  function startWalking() {
    setForm((f) => ({ ...f, where: "walk" }));
    setDrawing(false);
    setLine([]);
    setWalking(true);
    setPaused(false);
    setError(null);
    keepAwake();
    stopWatch.current = watchPosition(
      (f) => {
        setLiveFix(f);
        setError(null); // a fix arrived: clear any earlier GPS hiccup
        if (!pausedRef.current) setLine((d) => (acceptFix(d.at(-1) ?? null, f) ? [...d, [f.lat, f.lng]] : d));
      },
      (msg) => setError(msg),
    );
    requestAnimationFrame(() => mapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }
  function finishWalking() {
    setLine((d) => simplifyPath(d, 1.5));
    stopWalking();
    navigator.vibrate?.(40);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const { parcels } = useMemo(() => farmParcels(property.boundary, courses), [property.boundary, courses]);
  const all = useMemo(() => work ?? [], [work]);
  const inSeason = all.filter((w) => w.season === season);
  const done = inSeason.filter((w) => w.status === "done");
  const planned = plannedWork(all);
  const totals = seasonTotals(all).find((t) => t.season === season);
  const units = burnUnits(courses, all, today);
  const share = burnedShare(property, courses, all, season);

  /** The outline chosen for the entry being recorded. */
  const chosenArea = useMemo<BoundaryShape[] | null>(() => {
    if (form.where === "draw") return draft.length >= 3 ? [{ name: "Work area", rings: [draft.map(([lat, lng]) => [lng, lat] as [number, number])] }] : null;
    if (form.where === "walk") {
      const ring = line.length >= 2 ? bufferLine(line, widthM) : [];
      return ring.length >= 3 ? [{ name: "Strip", rings: [ring.map(([lat, lng]) => [lng, lat] as [number, number])] }] : null;
    }
    if (form.where.startsWith("course:")) return courses.find((c) => c.id === form.where.slice(7))?.boundary ?? null;
    if (form.where.startsWith("parcel:")) {
      const p = parcels.find((x) => x.key === form.where.slice(7));
      return p?.hasOutline ? [p.shape] : null;
    }
    return null;
  }, [form.where, draft, line, widthM, courses, parcels]);
  const areaAcres = chosenArea ? totalAcres(chosenArea) : 0;

  const areas = useMemo<MapArea[]>(() => {
    const list: MapArea[] = [...propertyAreas(property, courses)];
    for (const w of [...inSeason, ...planned.filter((p) => p.season !== season)])
      if (w.area?.length)
        list.push({
          id: `w:${w.id}`,
          label: `${HABITAT_KINDS[w.kind].label}${w.status === "planned" ? " (planned)" : ""} · ${formatDate(w.date)}`,
          color: HABITAT_KINDS[w.kind].color,
          shapes: w.area,
          kind: w.status === "planned" ? "preview" : "course",
          fillOpacity: 0.35,
        });
    if (chosenArea && (form.where === "draw" || (form.where === "walk" && !walking)))
      list.push({ id: "new", label: `New · ${formatAcres(areaAcres)}`, color: HABITAT_KINDS[form.kind].color, shapes: chosenArea, kind: "preview" });
    return list;
  }, [property, courses, inSeason, planned, season, chosenArea, form.where, form.kind, areaAcres, walking]);

  // Entries with no outline show as a dot where they were recorded.
  const points = useMemo<ExtraPoint[]>(
    () =>
      inSeason
        .filter((w) => !w.area?.length && w.lat != null && w.lng != null)
        .map((w) => ({ id: w.id, lat: w.lat!, lng: w.lng!, title: HABITAT_KINDS[w.kind].label, lines: [formatDate(w.date), w.notes ?? ""].filter(Boolean), color: HABITAT_KINDS[w.kind].color })),
    [inSeason],
  );

  function startDrawing() {
    setForm((f) => ({ ...f, where: "draw" }));
    setDraft([]);
    setDrawing(true);
    requestAnimationFrame(() => mapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.where === "draw" && !chosenArea) return setError("Tap at least 3 corners on the map, then Done.");
    if (form.where === "walk" && walking) return setError("Tap Finish when you reach the end of the strip, then Save.");
    if (form.where === "walk" && !chosenArea)
      return setError(widthM > 0 ? "Walk the strip first: tap Start walking at one end." : "Enter the strip's width in feet.");
    const area = chosenArea;
    const center = area ? workPoint({ area, lat: null, lng: null }) : null;
    const course = form.where.startsWith("course:") ? courses.find((c) => c.id === form.where.slice(7)) ?? null : courseAt(courses, center);
    const parcelId = form.where.startsWith("parcel:") ? form.where.slice(7) : course?.parcel_id ?? null;
    const typed = Number(form.acres);
    const row = {
      id: crypto.randomUUID(),
      property_id: property.id,
      date: form.date,
      season: seasonForDate(form.date),
      kind: form.kind,
      status: form.status,
      acres: area ? +areaAcres.toFixed(1) : typed > 0 ? typed : null,
      area,
      lat: center ? +center.lat.toFixed(6) : null,
      lng: center ? +center.lng.toFixed(6) : null,
      parcel_id: parcelId,
      course_id: course?.id ?? null,
      notes:
        [form.notes.trim(), form.where === "walk" && area ? `Walked strip: ${feet(lineM)} long × ${form.width} ft wide` : ""]
          .filter(Boolean)
          .join("\n") || null,
    };
    // Saved on the phone first, uploaded by QueueSync, so it works with no signal.
    enqueue(property.id, insertOp(property.id, "habitat_work", row));
    setSaved(`${HABITAT_KINDS[form.kind].label}${form.status === "planned" ? " planned" : " recorded"}${row.acres ? ` · ${formatAcres(row.acres)}` : ""}.`);
    if (row.season !== season) setSeason(row.season);
    setForm((f) => ({ ...blank(), kind: f.kind, status: f.status }));
    setDraft([]);
    setDrawing(false);
    setLine([]);
  }

  function markDone(w: HabitatWorkRow) {
    const date = w.date > today ? today : w.date;
    enqueue(property.id, updateOp(property.id, "habitat_work", [w.id], { status: "done", date, season: seasonForDate(date) }));
  }

  async function remove(w: Pending<HabitatWorkRow>) {
    if (!confirm(`Delete this ${HABITAT_KINDS[w.kind].label.toLowerCase()} entry?`)) return;
    if (w._pending) return void removeQueuedRow(property.id, w.id);
    const { error } = await sb.from("habitat_work").delete().eq("id", w.id);
    if (error) return setError(errorMessage(error));
    window.dispatchEvent(new CustomEvent(SYNCED_EVENT));
  }

  const canEdit = (w: HabitatWorkRow) => canManage || w.created_by === user.id || (w as Pending<HabitatWorkRow>)._pending;
  const home = property.lat != null && property.lng != null ? { lat: property.lat, lng: property.lng } : null;
  const where = (w: HabitatWorkRow) =>
    w.course_id ? courseName(w.course_id) : w.parcel_id ? parcels.find((p) => p.key === w.parcel_id)?.name ?? "" : "";

  return (
    <>
      <PageHeader title="Habitat work" icon="local_fire_department">
        <SeasonSelect value={season} onChange={setSeason} />
      </PageHeader>
      <ErrorNote error={error ?? loadError} />
      <OfflineNote show={offline} />

      <div ref={mapRef} className="scroll-mt-28">
        <MapView
          showLegend={false}
          marks={[]}
          courseName={courseName}
          dogName={dogName}
          home={home}
          areas={areas}
          extraPoints={points}
          draft={drawing ? draft : walking ? line : undefined}
          draftOpen={walking}
          onMapClick={drawing ? (lat, lng) => setDraft((d) => [...d, [lat, lng]]) : undefined}
          fitKey={`${property.id}|${season}`}
          className={`${walking ? "h-[65vh]" : "h-[45vh]"} min-h-[300px] ${drawing || walking ? "ring-4 ring-covey" : ""}`}
          overlay={
            walking ? (
              <div className="w-[min(100%,24rem)] space-y-2 rounded-xl bg-white/95 p-2 shadow">
                <div className="flex items-center gap-2 px-1 text-xs">
                  <span className={`h-2.5 w-2.5 rounded-full ${accuracyLabel(liveFix?.accuracy).good ? "bg-forest" : "bg-amber-500"}`} />
                  <span className="flex-1 font-semibold text-ink">{accuracyLabel(liveFix?.accuracy).text}</span>
                  <span className="text-bark">{feet(lineM)}</span>
                </div>
                {awake === false && <p className="px-1 text-[11px] text-amber-800">Keep the screen on while you walk: GPS stops when it locks.</p>}
                <div className="flex gap-2">
                  <button type="button" className="btn-secondary min-h-0 flex-1 py-2 text-sm" onClick={() => setPaused((v) => !v)}>
                    <Icon name={paused ? "play_arrow" : "pause"} /> {paused ? "Resume" : "Pause"}
                  </button>
                  <button type="button" className="btn-secondary min-h-0 px-2.5 py-2 text-xs" disabled={!line.length} onClick={() => setLine((d) => d.slice(0, Math.max(0, d.length - 10)))}>
                    <Icon name="undo" className="text-[16px]" /> Undo
                  </button>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn-secondary min-h-0 flex-1 py-1.5 text-xs" onClick={() => (stopWalking(), setLine([]))}>
                    Cancel
                  </button>
                  <button type="button" className="btn-primary min-h-0 flex-1 py-2 text-sm" disabled={line.length < 2} onClick={finishWalking}>
                    <Icon name="check" className="text-[16px]" /> Finish
                  </button>
                </div>
              </div>
            ) : drawing ? (
              <div className="flex items-center gap-2 rounded-xl bg-white/95 p-2 shadow">
                <span className="flex-1 px-1 text-xs font-semibold text-ink">
                  Tap each corner · {draft.length} point{draft.length === 1 ? "" : "s"}
                  {draft.length >= 3 ? ` · ${formatAcres(areaAcres)}` : ""}
                </span>
                <button type="button" className="btn-secondary min-h-0 px-2.5 py-1.5 text-xs" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>
                  <Icon name="undo" className="text-[16px]" /> Undo
                </button>
                <button
                  type="button"
                  className="btn-primary min-h-0 px-2.5 py-1.5 text-xs"
                  disabled={draft.length < 3}
                  onClick={() => (setDrawing(false), formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))}
                >
                  <Icon name="check" className="text-[16px]" /> Done
                </button>
              </div>
            ) : undefined
          }
        />
      </div>
      {areas.some((a) => a.id.startsWith("w:")) && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bark">
          {KIND_ORDER.filter((k) => all.some((w) => w.kind === k && w.area?.length)).map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: HABITAT_KINDS[k].color }} /> {HABITAT_KINDS[k].label}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border-2 border-dashed border-bark" /> Planned
          </span>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <form ref={formRef} onSubmit={save} className="card scroll-mt-28 space-y-3">
          <h2 className="h-section">Record work</h2>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {KIND_ORDER.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={form.kind === k}
                onClick={() => setForm({ ...form, kind: k })}
                className={`flex flex-col items-center gap-0.5 rounded-xl border p-2 text-[11px] font-semibold leading-tight ${
                  form.kind === k ? "border-forest bg-forest-light text-forest-dark" : "border-line text-bark"
                }`}
              >
                <Icon name={HABITAT_KINDS[k].icon} style={{ color: HABITAT_KINDS[k].color }} />
                <span className="text-center">{HABITAT_KINDS[k].label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-sand p-1 text-sm font-semibold">
            {(["done", "planned"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setForm({ ...form, status: s })}
                className={`rounded-lg py-1.5 ${form.status === s ? "bg-white text-forest-dark shadow-sm" : "text-bark"}`}
              >
                {s === "done" ? "Already done" : "Planned"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="hdate">
                {form.status === "planned" ? "Planned for" : "Date"}
              </label>
              <input id="hdate" type="date" className="input" value={form.date} required onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="hacres">
                Acres
              </label>
              {chosenArea ? (
                <div className="input flex items-center bg-sand text-bark">{formatAcres(areaAcres)} (from the outline)</div>
              ) : (
                <input id="hacres" type="number" inputMode="decimal" min={0} step="any" className="input" placeholder="e.g. 85" value={form.acres} onChange={(e) => setForm({ ...form, acres: e.target.value })} />
              )}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="hwhere">
              Where
            </label>
            <select
              id="hwhere"
              className="input"
              value={form.where}
              onChange={(e) => {
                const v = e.target.value as Where;
                if (v === "draw") return startDrawing();
                setDrawing(false);
                if (walking) stopWalking();
                setForm({ ...form, where: v });
              }}
            >
              <option value="none">No outline (just the acres)</option>
              <option value="draw">Draw the area on the map…</option>
              <option value="walk">Walk it end to end (a strip)…</option>
              {courses.length > 0 && (
                <optgroup label="Whole course">
                  {courses.map((c) => (
                    <option key={c.id} value={`course:${c.id}`}>
                      {c.name}
                      {c.boundary?.length ? "" : " (not outlined)"}
                    </option>
                  ))}
                </optgroup>
              )}
              {parcels.length > 0 && (
                <optgroup label="Whole parcel">
                  {parcels.map((p) => (
                    <option key={p.key} value={`parcel:${p.key}`}>
                      {p.name}
                      {p.hasOutline ? "" : " (not outlined)"}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {form.where === "draw" && !drawing && (
              <button type="button" className="mt-1 text-xs font-semibold text-forest underline" onClick={startDrawing}>
                {draft.length >= 3 ? "Redraw the area" : "Draw on the map"}
              </button>
            )}
            {form.where === "walk" && (
              <div className="mt-2 space-y-2 rounded-xl bg-sand p-3">
                <label className="label" htmlFor="hwidth">
                  Strip width (feet)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {WIDTHS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={form.width === String(w)}
                      onClick={() => setForm({ ...form, width: String(w) })}
                      className={`rounded-full border px-3 py-1 text-sm font-semibold ${form.width === String(w) ? "border-forest bg-forest-light text-forest-dark" : "border-line bg-white text-bark"}`}
                    >
                      {w}
                    </button>
                  ))}
                  <input
                    id="hwidth"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step="any"
                    className="input w-24"
                    value={form.width}
                    onChange={(e) => setForm({ ...form, width: e.target.value })}
                  />
                </div>
                {walking ? (
                  <p className="text-xs text-bark">Walking… {feet(lineM)} so far. Controls are on the map.</p>
                ) : line.length >= 2 ? (
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-bark">
                    <span>
                      {feet(lineM)} long × {form.width || 0} ft = <b className="text-ink">{formatAcres(areaAcres)}</b>
                    </span>
                    <button type="button" className="font-semibold text-forest underline" onClick={startWalking}>
                      Walk it again
                    </button>
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-bark">
                      Stand at one end, tap Start walking, walk the middle of the strip to the far end, then Finish. Works with no signal; keep the screen on.
                    </p>
                    <button type="button" className="btn-primary w-full" onClick={startWalking}>
                      <Icon name="directions_walk" /> Start walking
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="label" htmlFor="hnotes">
              Notes
            </label>
            <textarea id="hnotes" rows={2} className="input" placeholder={HABITAT_KINDS[form.kind].hint} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <button type="submit" className="btn-primary w-full">
            <Icon name="save" /> {form.status === "planned" ? "Add to plan" : "Save"}
          </button>
          {saved && (
            <p className="flex items-center gap-1 text-sm text-forest-dark">
              <Icon name="check_circle" className="text-[18px]" /> {saved}
            </p>
          )}
        </form>

        <div className="space-y-4">
          <section className="card space-y-3">
            <h2 className="h-section">Burn rotation</h2>
            {share ? (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-2xl">{Math.round(share.share * 100)}%</span>
                  <span className="text-sm text-bark">
                    {formatAcres(share.burned)} of {formatAcres(share.total)} burned in {season}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-sand-dark">
                  <div className="h-full bg-[#e8590c]" style={{ width: `${Math.round(share.share * 100)}%` }} />
                </div>
                <p className="text-xs text-bark">{share.note}</p>
              </>
            ) : (
              <p className="text-sm text-bark">Outline the property or its courses to see how much is burned each season.</p>
            )}
            {units.length > 0 && (
              <ul className="divide-y divide-line text-sm">
                {units.map((u) => (
                  <li key={u.id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate">{u.name}</span>
                    <span className="text-xs text-bark">{u.lastBurn ? formatDate(u.lastBurn) : "No burn recorded"}</span>
                    <span
                      className={`pill ${u.seasonsSince == null || u.seasonsSince >= 3 ? "bg-amber-100 text-amber-900" : u.seasonsSince === 0 ? "bg-forest-light text-forest-dark" : ""}`}
                    >
                      {u.seasonsSince == null ? "Due" : u.seasonsSince === 0 ? "This season" : `${u.seasonsSince} season${u.seasonsSince === 1 ? "" : "s"} ago`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card space-y-2">
            <h2 className="h-section">Plan</h2>
            {planned.length === 0 ? (
              <p className="text-sm text-bark">Nothing planned. Choose Planned when recording to build this season&apos;s burn and work plan.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {planned.map((w) => (
                  <li key={w.id} className="flex items-center gap-2 py-2">
                    <Icon name={HABITAT_KINDS[w.kind].icon} style={{ color: HABITAT_KINDS[w.kind].color }} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{HABITAT_KINDS[w.kind].label}</span>
                      {where(w) ? ` · ${where(w)}` : ""}
                      <span className="block text-xs text-bark">
                        {formatDate(w.date)}
                        {workAcres(w) ? ` · ${formatAcres(workAcres(w))}` : ""}
                        {w.notes ? ` · ${w.notes}` : ""}
                      </span>
                    </span>
                    {canEdit(w) && (
                      <button type="button" className="btn-secondary min-h-0 px-2.5 py-1 text-xs" onClick={() => markDone(w)}>
                        <Icon name="check" className="text-[16px]" /> Done
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="card mt-4 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="h-section">Work log · {season}</h2>
          {totals && <span className="text-xs text-bark">{totals.entries} entr{totals.entries === 1 ? "y" : "ies"}</span>}
        </div>
        {totals && (
          <div className="flex flex-wrap gap-1.5">
            {KIND_ORDER.filter((k) => totals.byKind[k]).map((k) => (
              <span key={k} className="pill">
                <Icon name={HABITAT_KINDS[k].icon} className="text-[15px]" style={{ color: HABITAT_KINDS[k].color }} />
                {HABITAT_KINDS[k].label} · {totals.byKind[k]!.acres ? formatAcres(totals.byKind[k]!.acres) : `${totals.byKind[k]!.count}×`}
              </span>
            ))}
          </div>
        )}
        {work === null ? (
          <Loading />
        ) : done.length === 0 ? (
          <Empty icon="local_fire_department" title="No habitat work recorded this season">
            Record burns, mowing, discing, food plots and other work above. It saves with no signal and uploads later.
          </Empty>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {done.map((w) => (
              <li key={w.id} className="flex items-center gap-2 py-2">
                <Icon name={HABITAT_KINDS[w.kind].icon} style={{ color: HABITAT_KINDS[w.kind].color }} />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{HABITAT_KINDS[w.kind].label}</span>
                  {where(w) ? ` · ${where(w)}` : ""}
                  <span className="block text-xs text-bark">
                    {formatDate(w.date)}
                    {workAcres(w) ? ` · ${formatAcres(workAcres(w))}` : ""}
                    {w.notes ? ` · ${w.notes}` : ""}
                    {(w as Pending<HabitatWorkRow>)._pending ? " · Waiting to upload" : ""}
                  </span>
                </span>
                {canEdit(w) && (
                  <button type="button" className="p-1 text-bark" aria-label="Delete entry" onClick={() => remove(w)}>
                    <Icon name="delete" className="text-[20px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
