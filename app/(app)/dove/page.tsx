"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { useProperty } from "@/components/PropertyProvider";
import { useOutbox } from "@/components/QueueSync";
import { ErrorNote, OfflineNote, PageHeader } from "@/components/ui";
import DoveFields from "@/components/DoveFields";
import DoveSetup from "@/components/DoveSetup";
import QuickField from "@/components/QuickField";
import { BAIT_DAYS, baitStatus, short } from "@/lib/huntAreas";
import { useDoveShoots, useHabitat, useHuntAreas, useMarks } from "@/components/useCounts";
import { errorMessage } from "@/lib/data";
import {
  DOVE_BAG,
  bagNote,
  clearLive,
  doveTotals,
  fieldStats,
  liveHours,
  loadLive,
  prepTimeline,
  saveLive,
  shellsPerBird,
  tap,
  undo,
  type LiveShoot,
} from "@/lib/dove";
import { containsPoint } from "@/lib/geo";
import { getPosition } from "@/lib/gps";
import { enqueue, insertOp, removeQueuedRow } from "@/lib/outbox";
import { farmParcels, parcelAt } from "@/lib/parcels";
import { currentSeason, formatDate, seasonForDate, todayISO } from "@/lib/seasons";
import { isReadOnlyError } from "@/lib/support";
import { fetchConditions, fetchPastConditions, huntWeatherFields } from "@/lib/weather";
import type { DoveShootRow } from "@/types/database";

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

function elapsed(from: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
}

/** Number input that keeps empty as null. */
function NumField({
  id,
  label,
  value,
  onChange,
  min = 0,
  max,
  step,
  hint,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
        {hint && <span className="font-normal normal-case text-bark/70"> {hint}</span>}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        className="input"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      />
    </div>
  );
}

/**
 * Dove: shoots on dove fields. A live hit/miss counter for the field (works with no signal), or log a shoot after
 * the fact; season numbers, the best fields, and a field prep timeline.
 */
export default function DovePage() {
  const { sb, property, courses, canManage, user } = useProperty();
  const { shoots, error: loadError, offline } = useDoveShoots();
  const { flush } = useOutbox();
  const farm = useMemo(() => farmParcels(property.boundary, courses), [property.boundary, courses]);
  const [live, setLive] = useState<LiveShoot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [field, setField] = useState("");
  const [guns, setGuns] = useState(1);
  const [finish, setFinish] = useState<null | { guns: number; birds: number | null; shells: number | null; hours: number | null; notes: string }>(null);
  const [past, setPast] = useState<null | { date: string; field: string; guns: number; birds: number | null; shells: number | null; hours: number | null; notes: string }>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const season = currentSeason();
  // Dove fields the club set up (self-serve walkthrough), their prep work and this season's scouting.
  const { areas: areaRows, reload: reloadAreas } = useHuntAreas("dove_field");
  const areas = useMemo(() => areaRows ?? [], [areaRows]);
  const { work } = useHabitat();
  const { marks } = useMarks(season);
  const [setup, setSetup] = useState<null | "fields" | "stands" | "crops" | "auto">(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add")) setAdding(true);
    const q = new URLSearchParams(window.location.search).get("setup");
    if (q) setSetup(q === "fields" || q === "stands" || q === "crops" ? q : "auto");
  }, []);

  useEffect(() => {
    setLive(loadLive(property.id));
    setLoaded(true);
  }, [property.id]);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    // Keep the screen on while counting, where supported.
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => {
      clearInterval(t);
      lock?.release().catch(() => {});
    };
  }, [live?.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => (shoots ?? []).filter((s) => !removed.has(s.id)), [shoots, removed]);
  const thisSeason = useMemo(() => all.filter((s) => s.season === season), [all, season]);
  const totals = useMemo(() => doveTotals(thisSeason), [thisSeason]);
  const fields = useMemo(() => fieldStats(all), [all]);
  const fieldNames = useMemo(
    () => [...new Set([...areas.map((a) => a.name), ...all.map((s) => s.field?.trim()).filter((f): f is string => !!f), ...courses.map((c) => c.name), ...farm.parcels.map((p) => p.name)])],
    [areas, all, courses, farm.parcels],
  );

  /** Course / parcel links for a field name or a spot. */
  function place(name: string, lat: number | null, lng: number | null) {
    const n = name.trim().toLowerCase();
    const course =
      courses.find((c) => c.name.toLowerCase() === n) ?? (lat != null && lng != null ? courses.find((c) => containsPoint(c.boundary, lat, lng)) : undefined);
    const parcel =
      farm.parcels.find((p) => p.name.toLowerCase() === n) ?? (lat != null && lng != null && farm.parcels.length > 1 ? parcelAt(farm.parcels, lat, lng) : undefined);
    return { course_id: course?.id ?? null, parcel_id: parcel ? parcel.key : null };
  }

  function update(s: LiveShoot | null) {
    setLive(s);
    if (s) saveLive(s);
    else clearLive(property.id);
  }

  async function start() {
    setStarting(true);
    setError(null);
    let lat: number | null = null;
    let lng: number | null = null;
    try {
      const f = await withTimeout(getPosition(), 8000);
      lat = f.lat;
      lng = f.lng;
    } catch {
      // No fix: the shoot is still logged, just without a spot.
    }
    const s: LiveShoot = {
      propertyId: property.id,
      startedAt: new Date().toISOString(),
      field: field.trim(),
      courseId: null,
      parcelId: null,
      lat,
      lng,
      guns,
      hits: 0,
      misses: 0,
      log: [],
    };
    const wLat = lat ?? property.lat;
    const wLng = lng ?? property.lng;
    if (wLat != null && wLng != null) {
      try {
        const w = huntWeatherFields(await withTimeout(fetchConditions(wLat, wLng), 6000));
        s.weather = { weather: w.weather, temperature: w.temperature, wind: w.wind };
      } catch {
        // Weather is a nice-to-have.
      }
    }
    update(s);
    setStarting(false);
  }

  function count(what: "hit" | "miss") {
    if (!live) return;
    const next = tap(live, what);
    update(next);
    navigator.vibrate?.(what === "hit" ? 40 : 15);
    if (what === "hit" && next.hits === DOVE_BAG) {
      navigator.vibrate?.([80, 60, 80]);
      setFlash(`Limit reached: ${DOVE_BAG} birds`);
      setTimeout(() => setFlash(null), 3000);
    }
  }

  function save(row: Omit<DoveShootRow, "id" | "property_id" | "created_by" | "created_at">, msg: string) {
    try {
      // A shoot on a set-up dove field (by name, or by where it was) is tied to that field.
      const n = (row.field ?? "").trim().toLowerCase();
      const area =
        areas.find((a) => a.name.trim().toLowerCase() === n) ??
        (row.lat != null && row.lng != null ? areas.find((a) => containsPoint(a.boundary, row.lat!, row.lng!)) : undefined);
      enqueue(property.id, insertOp(property.id, "dove_shoots", { id: crypto.randomUUID(), property_id: property.id, ...row, ...(area ? { area_id: area.id } : {}) }));
      flush();
      setFlash(msg);
      setTimeout(() => setFlash(null), 2400);
      return true;
    } catch (e) {
      setError(isReadOnlyError(e) ? errorMessage(e) : `Couldn't save: ${errorMessage(e)}`);
      return false;
    }
  }

  function saveLiveShoot() {
    if (!live || !finish) return;
    const date = todayISO();
    const ok = save(
      {
        season: seasonForDate(date),
        date,
        field: live.field || null,
        ...place(live.field, live.lat, live.lng),
        lat: live.lat,
        lng: live.lng,
        guns: Math.max(1, finish.guns),
        birds: finish.birds ?? live.hits,
        shells: finish.shells,
        my_birds: live.hits,
        my_shells: live.hits + live.misses,
        hours: finish.hours,
        started_at: live.startedAt,
        weather: live.weather?.weather ?? null,
        temperature: live.weather?.temperature ?? null,
        wind: live.weather?.wind ?? null,
        notes: finish.notes.trim() || null,
      },
      "Dove shoot saved",
    );
    if (ok) {
      setFinish(null);
      update(null);
    }
  }

  async function savePast() {
    if (!past || past.birds == null) return;
    let w: { weather: string; temperature: string; wind: string } | null = null;
    if (property.lat != null && property.lng != null) {
      try {
        // Dove shoots are usually afternoons: that day's 3 PM weather.
        const c = huntWeatherFields(await withTimeout(fetchPastConditions(property.lat, property.lng, past.date, todayISO(), 15), 6000));
        w = { weather: c.weather, temperature: c.temperature, wind: c.wind };
      } catch {}
    }
    const ok = save(
      {
        season: seasonForDate(past.date),
        date: past.date,
        field: past.field.trim() || null,
        ...place(past.field, null, null),
        lat: null,
        lng: null,
        guns: Math.max(1, past.guns),
        birds: past.birds,
        shells: past.shells,
        my_birds: null,
        my_shells: null,
        hours: past.hours,
        started_at: null,
        weather: w?.weather ?? null,
        temperature: w?.temperature ?? null,
        wind: w?.wind ?? null,
        notes: past.notes.trim() || null,
      },
      "Dove shoot logged",
    );
    if (ok) setPast(null);
  }

  async function remove(s: DoveShootRow & { _pending?: boolean }) {
    if (!confirm(`Delete the ${formatDate(s.date)} dove shoot${s.field ? ` on ${s.field}` : ""}?`)) return;
    if (!removeQueuedRow(property.id, s.id)) {
      const { data, error } = await sb.from("dove_shoots").delete().eq("id", s.id).select("id");
      if (error) return setError(errorMessage(error));
      if (!data?.length) return setError("Only a manager or the person who logged it can delete this shoot.");
    }
    setRemoved((r) => new Set(r).add(s.id));
  }

  if (!loaded) return null;

  // ---- Live counter -------------------------------------------------------------------------------
  if (live) {
    const shells = live.hits + live.misses;
    const bag = bagNote(live.hits);
    const avg = shellsPerBird(live.hits, shells);
    return (
      <div className="mx-auto max-w-md space-y-3">
        <div className="card flex items-center gap-3 py-3">
          <Icon name="flutter_dash" className="text-3xl text-forest" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-lg">{live.field || "Dove shoot"}</div>
            <div className="text-xs text-bark">
              {elapsed(live.startedAt, now)} elapsed
              {live.weather && ` · ${live.weather.temperature} ${live.weather.weather} · ${live.weather.wind}`}
            </div>
          </div>
        </div>
        <ErrorNote error={error} />

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className={`card px-2 py-2.5 ${bag.full ? "border-forest bg-forest-light" : ""}`}>
            <div className="font-display text-3xl">{live.hits}</div>
            <div className="text-xs text-bark">Birds · {bag.full ? "limit" : `${bag.left} left`}</div>
          </div>
          <div className="card px-2 py-2.5">
            <div className="font-display text-3xl">{shells}</div>
            <div className="text-xs text-bark">Shells</div>
          </div>
          <div className="card px-2 py-2.5">
            <div className="font-display text-3xl">{avg ?? "–"}</div>
            <div className="text-xs text-bark">Shells / bird</div>
          </div>
        </div>
        <div className="flex gap-1" aria-label={`${live.hits} of ${DOVE_BAG} birds`}>
          {Array.from({ length: DOVE_BAG }, (_, i) => (
            <span key={i} className={`h-2 flex-1 rounded-full ${i < live.hits ? "bg-forest" : "bg-sand-dark"}`} />
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => count("hit")}
            className="flex h-44 flex-col items-center justify-center gap-1 rounded-3xl bg-forest text-white shadow-lg transition active:scale-[0.97]"
          >
            <Icon name="check_circle" fill className="text-5xl" />
            <span className="text-xl font-bold">Bird down</span>
            <span className="text-sm opacity-90">Hit</span>
          </button>
          <button
            type="button"
            onClick={() => count("miss")}
            className="flex h-44 flex-col items-center justify-center gap-1 rounded-3xl bg-bark text-white shadow-lg transition active:scale-[0.97]"
          >
            <Icon name="close" className="text-5xl" />
            <span className="text-xl font-bold">Miss</span>
            <span className="text-sm opacity-90">Shell fired</span>
          </button>
        </div>

        {flash && (
          <div className="rounded-xl bg-ink px-4 py-2 text-center text-sm font-semibold text-white">
            <Icon name="check_circle" className="mr-1 text-[18px]" />
            {flash}
          </div>
        )}

        <button type="button" className="btn-secondary w-full" disabled={!live.log.length} onClick={() => update(undo(live))}>
          <Icon name="undo" /> Undo last tap
        </button>
        <p className="text-center text-xs text-bark">
          Counts your own gun and stays on this phone, even with no signal. Daily bag {DOVE_BAG} (federal limit, mourning and
          white-winged combined); check your state&apos;s rules.
        </p>
        <button
          type="button"
          className="btn-primary h-14 w-full text-base"
          onClick={() => setFinish({ guns: live.guns, birds: live.guns > 1 ? null : live.hits, shells: live.guns > 1 ? null : shells, hours: liveHours(live.startedAt), notes: "" })}
        >
          <Icon name="flag" /> Finish shoot
        </button>
        <button
          type="button"
          className="btn-ghost w-full text-xs"
          onClick={() => confirm("Discard this shoot? The counts won't be saved.") && update(null)}
        >
          Discard shoot
        </button>

        {finish && (
          <div className="fixed inset-0 z-[1100] flex items-end bg-black/40" onClick={() => setFinish(null)}>
            <div
              className="max-h-[90dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5"
              style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center">
                <h2 className="h-section">Finish the shoot</h2>
                <button className="ml-auto p-1 text-bark" onClick={() => setFinish(null)} aria-label="Close">
                  <Icon name="close" />
                </button>
              </div>
              <p className="text-sm text-bark">
                Your gun: <strong>{live.hits}</strong> bird{live.hits === 1 ? "" : "s"} on <strong>{shells}</strong> shell
                {shells === 1 ? "" : "s"}.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <NumField id="fin-guns" label="Guns" value={finish.guns} min={1} onChange={(v) => setFinish({ ...finish, guns: v ?? 1 })} />
                <NumField id="fin-hours" label="Hours" value={finish.hours} step={0.25} onChange={(v) => setFinish({ ...finish, hours: v })} />
                <NumField
                  id="fin-birds"
                  label="Party birds"
                  hint={finish.guns > 1 ? "(all guns)" : ""}
                  value={finish.birds}
                  onChange={(v) => setFinish({ ...finish, birds: v })}
                />
                <NumField id="fin-shells" label="Party shells" hint="(optional)" value={finish.shells} onChange={(v) => setFinish({ ...finish, shells: v })} />
              </div>
              <div>
                <label className="label" htmlFor="fin-notes">
                  Notes (optional)
                </label>
                <textarea
                  id="fin-notes"
                  rows={2}
                  className="input"
                  placeholder="e.g. birds came off the pecan grove late, north end best"
                  value={finish.notes}
                  onChange={(e) => setFinish({ ...finish, notes: e.target.value })}
                />
              </div>
              <button type="button" className="btn-primary h-14 w-full text-base" onClick={saveLiveShoot}>
                <Icon name="check" /> Save shoot
              </button>
              {finish.birds == null && <p className="text-center text-xs text-bark">Leave party birds empty to use your own count ({live.hits}).</p>}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Add one field on the spot -------------------------------------------------------------------
  if (adding && canManage)
    return (
      <QuickField
        areas={areas}
        onClose={() => {
          setAdding(false);
          if (window.location.search.includes("add")) window.history.replaceState(null, "", "/dove");
        }}
        onSaved={(name) => {
          setAdding(false);
          if (window.location.search.includes("add")) window.history.replaceState(null, "", "/dove");
          setFlash(`${name} added. Tap Log work or Scout on its card.`);
          setTimeout(() => setFlash(null), 4000);
        }}
      />
    );

  // ---- Setup walkthrough --------------------------------------------------------------------------
  if (setup && canManage)
    return (
      <DoveSetup
        areas={areas}
        work={work ?? []}
        reload={reloadAreas}
        start={setup === "auto" ? undefined : setup}
        onClose={() => {
          setSetup(null);
          if (window.location.search.includes("setup")) window.history.replaceState(null, "", "/dove");
        }}
      />
    );

  // ---- Overview -----------------------------------------------------------------------------------
  const list = showAll ? all : all.slice(0, 10);
  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-4">
      <PageHeader title="Dove" icon="flutter_dash" />
      <ErrorNote error={error ?? loadError} />
      <OfflineNote show={offline} />
      {flash && (
        <div className="rounded-xl bg-ink px-4 py-2 text-center text-sm font-semibold text-white">
          <Icon name="check_circle" className="mr-1 text-[18px]" />
          {flash}
        </div>
      )}

      {areaRows && <DoveFields areas={areas} work={work ?? []} marks={marks ?? []} onSetup={(step) => setSetup(step ?? "auto")} onAdd={() => setAdding(true)} />}

      <section className="card space-y-3">
        <h2 className="h-section flex items-center gap-2">
          <Icon name="play_circle" className="text-forest" /> Start a shoot
        </h2>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <div>
            <label className="label" htmlFor="dove-field">
              Field
            </label>
            <input
              id="dove-field"
              className="input"
              list="dove-fields"
              placeholder="e.g. Sunflower field"
              value={field}
              onChange={(e) => setField(e.target.value)}
              maxLength={120}
            />
            <datalist id="dove-fields">
              {fieldNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
          {(() => {
            // Logged feed on the chosen field: say so before anyone starts shooting.
            const a = areas.find((x) => x.name.trim().toLowerCase() === field.trim().toLowerCase());
            const b = a && baitStatus(work ?? [], a.id, todayISO());
            if (!b || b.state === "clear") return null;
            return (
              <p className="col-span-2 flex items-start gap-1.5 rounded-lg bg-[#fdf3d0] px-2 py-1.5 text-xs text-[#5c4a12]">
                <Icon name="block" className="text-[16px]" />
                {b.state === "baited"
                  ? `Feed was logged on ${a!.name} (${short(b.fedOn)}) and not marked gone. No dove hunting until ${BAIT_DAYS} days after it's all gone.`
                  : `${a!.name} isn't clear of feed until ${short(b.clearOn)}.`}
              </p>
            );
          })()}
          <div>
            <span className="label">Guns</span>
            <div className="flex items-center gap-1">
              <button type="button" className="btn-secondary min-h-[48px] px-3" aria-label="Fewer guns" onClick={() => setGuns((g) => Math.max(1, g - 1))}>
                <Icon name="remove" />
              </button>
              <span className="w-8 text-center font-display text-xl">{guns}</span>
              <button type="button" className="btn-secondary min-h-[48px] px-3" aria-label="More guns" onClick={() => setGuns((g) => Math.min(200, g + 1))}>
                <Icon name="add" />
              </button>
            </div>
          </div>
        </div>
        <button type="button" className="btn-primary h-14 w-full text-base" disabled={starting} onClick={start}>
          <Icon name={starting ? "progress_activity" : "flutter_dash"} className={starting ? "animate-spin" : ""} />
          {starting ? "Starting…" : "Start shoot"}
        </button>
        <p className="text-xs text-bark">
          A big Bird down / Miss counter for your gun, with the daily bag and shells per bird. Works with no signal; weather
          and your spot are filled in when you start.
        </p>
      </section>

      {past ? (
        <section className="card space-y-3">
          <div className="flex items-center">
            <h2 className="h-section">Log a past shoot</h2>
            <button className="ml-auto p-1 text-bark" onClick={() => setPast(null)} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="past-date">
                Date
              </label>
              <input
                id="past-date"
                type="date"
                className="input"
                max={todayISO()}
                value={past.date}
                onChange={(e) => setPast({ ...past, date: e.target.value || todayISO() })}
              />
            </div>
            <div>
              <label className="label" htmlFor="past-field">
                Field
              </label>
              <input
                id="past-field"
                className="input"
                list="dove-fields"
                value={past.field}
                onChange={(e) => setPast({ ...past, field: e.target.value })}
                maxLength={120}
              />
            </div>
            <NumField id="past-guns" label="Guns" value={past.guns} min={1} onChange={(v) => setPast({ ...past, guns: v ?? 1 })} />
            <NumField id="past-birds" label="Birds (all guns)" value={past.birds} onChange={(v) => setPast({ ...past, birds: v })} />
            <NumField id="past-shells" label="Shells" hint="(optional)" value={past.shells} onChange={(v) => setPast({ ...past, shells: v })} />
            <NumField id="past-hours" label="Hours" hint="(optional)" step={0.25} value={past.hours} onChange={(v) => setPast({ ...past, hours: v })} />
          </div>
          <div>
            <label className="label" htmlFor="past-notes">
              Notes (optional)
            </label>
            <textarea id="past-notes" rows={2} className="input" value={past.notes} onChange={(e) => setPast({ ...past, notes: e.target.value })} />
          </div>
          <button type="button" className="btn-primary w-full" disabled={past.birds == null} onClick={savePast}>
            <Icon name="check" /> Save shoot
          </button>
        </section>
      ) : (
        <button
          type="button"
          className="btn-secondary w-full"
          onClick={() => setPast({ date: todayISO(), field: "", guns: 1, birds: null, shells: null, hours: null, notes: "" })}
        >
          <Icon name="history" /> Log a past shoot
        </button>
      )}

      <section className="card space-y-2">
        <h2 className="h-section">This season ({season})</h2>
        {totals.shoots === 0 ? (
          <p className="text-sm text-bark">No dove shoots logged yet this season.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Stat label="Shoots" value={totals.shoots} />
            <Stat label="Birds" value={totals.birds} />
            <Stat label="Birds per gun" value={totals.birdsPerGun ?? "–"} />
            <Stat label="Shells per bird" value={totals.shellsPerBird ?? "–"} />
          </div>
        )}
        {totals.myShells > 0 && (
          <p className="text-xs text-bark">
            Your own gun (live counter): {totals.myBirds} birds on {totals.myShells} shells
            {totals.myBirds ? `, ${shellsPerBird(totals.myBirds, totals.myShells)} shells per bird` : ""}.
          </p>
        )}
      </section>

      {fields.length > 0 && (
        <section className="card space-y-2">
          <h2 className="h-section">Fields</h2>
          <ul className="divide-y divide-line text-sm">
            {fields.map((f, i) => (
              <li key={f.field} className="flex items-center gap-3 py-2">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i === 0 ? "bg-forest text-white" : "bg-sand-dark"}`}>
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{f.field}</div>
                  <div className="text-xs text-bark">
                    {f.shoots} shoot{f.shoots === 1 ? "" : "s"} · {f.birds} birds · last {formatDate(f.last)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-lg">{f.birdsPerGun}</div>
                  <div className="text-[11px] text-bark">per gun</div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <span className="font-semibold">Shoots</span>
          <span className="pill">{all.length}</span>
        </div>
        {all.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-bark">Start a shoot on the field, or log one you&apos;ve already had.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <Icon name="flutter_dash" className="mt-0.5 text-[20px] text-forest" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {formatDate(s.date)}
                    {s.field ? ` · ${s.field}` : ""}
                  </div>
                  <div className="text-xs text-bark">
                    {s.birds} bird{s.birds === 1 ? "" : "s"} · {s.guns} gun{s.guns === 1 ? "" : "s"}
                    {s.shells ? ` · ${s.shells} shells` : ""}
                    {s.my_shells ? ` · your gun ${s.my_birds ?? 0}/${s.my_shells}` : ""}
                    {s.hours ? ` · ${s.hours} h` : ""}
                    {s.temperature ? ` · ${s.temperature} ${s.weather ?? ""}` : ""}
                  </div>
                  {s.notes && <div className="text-ink/80">{s.notes}</div>}
                  {s._pending && <div className="text-xs text-amber-700">Waiting to upload</div>}
                </div>
                {(canManage || s.created_by === user.id || s._pending) && (
                  <button className="p-1 text-bark" aria-label="Delete shoot" onClick={() => remove(s)}>
                    <Icon name="delete" className="text-[20px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {all.length > list.length && (
          <button className="w-full border-t border-line py-2 text-sm font-semibold text-forest" onClick={() => setShowAll(true)}>
            Show all {all.length}
          </button>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="h-section flex items-center gap-2">
          <Icon name="agriculture" className="text-forest" /> Dove field prep
        </h2>
        <p className="text-xs text-bark">Typical timing, counted back from opening day. Log plantings and mowing in Habitat work.</p>
        <ol className="space-y-1.5 text-sm">
          {prepTimeline().map((p) => (
            <li key={p.title} className="flex gap-3">
              <span className="w-16 shrink-0 text-xs font-semibold text-forest-dark">{p.daysBefore ? `${p.daysBefore} days` : "Opener"}</span>
              <span>
                <strong>{p.title}.</strong> <span className="text-bark">{p.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <Link href="/habitat" className="btn-secondary min-h-0 py-2 text-sm">
          <Icon name="local_fire_department" className="text-[18px]" /> Habitat work
        </Link>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-sand px-2 py-2.5">
      <div className="font-display text-2xl">{value}</div>
      <div className="text-xs text-bark">{label}</div>
    </div>
  );
}
