"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import type { ExtraPoint, MapArea } from "./MapView";
import { useProperty } from "./PropertyProvider";
import { parsePair } from "@/lib/coords";
import { containsPoint } from "@/lib/geo";
import { formatCoord, getPosition } from "@/lib/gps";
import { enqueue, insertOp } from "@/lib/outbox";
import { COVEY_SIZES, PAST_HOW, localTimestamp, weatherLine } from "@/lib/scouting";
import { formatDate, seasonForDate, todayISO } from "@/lib/seasons";
import { fetchPastConditions, huntWeatherFields } from "@/lib/weather";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />,
});

/**
 * Log a covey seen on an earlier day: what (date, time, how found, size, notes, that morning's weather),
 * then where (tap the map, use your location, or paste coordinates). Saved through the offline outbox.
 */
export default function PastCovey({ areas, onDone }: { areas: MapArea[]; onDone: (msg: string) => void }) {
  const { property, courses, courseName, dogName } = useProperty();
  const [step, setStep] = useState<1 | 2>(1);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("08:00");
  const [how, setHow] = useState("seen");
  const [birds, setBirds] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [weather, setWeather] = useState("");
  const [weatherState, setWeatherState] = useState<"idle" | "loading" | "done" | "error" | "none">("idle");
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null);
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const today = todayISO();

  // Load that day's weather at that hour from the property's center (editable; not loaded for future dates).
  useEffect(() => {
    if (property.lat == null || property.lng == null) return setWeatherState("none");
    if (!date || date > today) return;
    let live = true;
    setWeatherState("loading");
    const hour = Number(time.slice(0, 2)) || 8;
    fetchPastConditions(property.lat, property.lng, date, today, hour)
      .then((c) => {
        if (!live) return;
        setWeather(weatherLine(huntWeatherFields(c)).replace(/^Weather: /, ""));
        setWeatherState("done");
      })
      .catch(() => live && setWeatherState("error"));
    return () => {
      live = false;
    };
  }, [date, time, property.lat, property.lng, today]);

  const course = spot ? courses.find((c) => containsPoint(c.boundary, spot.lat, spot.lng)) ?? null : null;
  const points = useMemo<ExtraPoint[]>(
    () => (spot ? [{ id: "spot", lat: spot.lat, lng: spot.lng, title: "Covey here", lines: [formatDate(date)], color: "#e76624" }] : []),
    [spot, date],
  );

  async function useMyLocation() {
    setError(null);
    try {
      const f = await getPosition();
      setSpot({ lat: f.lat, lng: f.lng });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get your location.");
    }
  }

  function usePasted() {
    const p = parsePair(paste);
    if (!p) return setError("Couldn't read those coordinates. Try 31.9466, -85.645 or 31.9466 N 85.645 W.");
    setError(null);
    setSpot(p);
  }

  function save() {
    if (!spot) return setError("Tap the map where you saw the covey.");
    const line = weather.trim() ? `Weather: ${weather.trim()}` : "";
    enqueue(
      property.id,
      insertOp(property.id, "gps_marks", {
        id: crypto.randomUUID(),
        property_id: property.id,
        type: "covey",
        category: how,
        birds,
        lat: +spot.lat.toFixed(6),
        lng: +spot.lng.toFixed(6),
        accuracy: null,
        season: seasonForDate(date),
        timestamp: localTimestamp(date, time),
        notes: [notes.trim(), line].filter(Boolean).join("\n") || null,
        hunt_id: null,
        dog_id: null,
        course_id: course?.id ?? null,
      }),
    );
    onDone(`Covey from ${formatDate(date)} saved${course ? ` on ${course.name}` : ""}.`);
  }

  return (
    <section className="card space-y-3 border-2 border-covey">
      <div className="flex items-center gap-2">
        <h2 className="h-section flex-1">{step === 1 ? "What did you see?" : "Where did you see it?"}</h2>
        <span className="text-xs text-bark">Step {step} of 2</span>
        <button type="button" className="p-1 text-bark" aria-label="Close" onClick={() => onDone("")}>
          <Icon name="close" />
        </button>
      </div>

      {step === 1 ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Date</span>
              <input type="date" className="input" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label className="block">
              <span className="label">About what time</span>
              <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          <div>
            <span className="label">How you found it</span>
            <div className="flex flex-wrap gap-1.5">
              {PAST_HOW.map((h) => (
                <button key={h.id} type="button" aria-pressed={how === h.id} className={`chip ${how === h.id ? "chip-on" : ""}`} onClick={() => setHow(h.id)}>
                  {h.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Covey size</span>
            <div className="flex flex-wrap gap-1.5">
              {COVEY_SIZES.map((n) => (
                <button key={String(n)} type="button" aria-pressed={birds === n} className={`chip ${birds === n ? "chip-on" : ""}`} onClick={() => setBirds(n)}>
                  {n == null ? "Not sure" : `~${n}`}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="label">Notes</span>
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cover, what the birds did, who was there…" />
          </label>
          <label className="block">
            <span className="label">
              Weather that morning{" "}
              {weatherState === "loading" && <span className="font-normal normal-case text-bark">· loading…</span>}
            </span>
            <input className="input" value={weather} onChange={(e) => setWeather(e.target.value)} placeholder="e.g. Clear · 41°F · NW 6 mph" />
            <span className="mt-1 block text-xs text-bark">
              {weatherState === "done"
                ? `Filled in from the weather service's records for ${formatDate(date)} at ${time}. Change it if you remember different.`
                : weatherState === "error"
                  ? "Couldn't load that day's weather. Type it in if you remember."
                  : weatherState === "none"
                    ? "Set the property's location in Manage to fill this in automatically."
                    : ""}
            </span>
          </label>
          <button type="button" className="btn-primary w-full" disabled={!date} onClick={() => setStep(2)}>
            Next: where <Icon name="arrow_forward" />
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-bark">Tap the map where you saw it. Switch to Hybrid to find roads, field edges and tree lines.</p>
          <MapView
            className="h-[50vh] min-h-[280px] ring-4 ring-covey"
            marks={[]}
            courseName={courseName}
            dogName={dogName}
            areas={areas}
            extraPoints={points}
            showLegend={false}
            onMapClick={(lat, lng) => (setSpot({ lat, lng }), setError(null))}
            home={property.lat != null && property.lng != null ? { lat: property.lat, lng: property.lng } : null}
            fitKey={`past:${property.id}`}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary min-h-0 px-3 py-1.5 text-sm" onClick={useMyLocation}>
              <Icon name="my_location" className="text-[18px]" /> I&apos;m standing there
            </button>
            <div className="flex min-w-[14rem] flex-1 gap-2">
              <input className="input flex-1 py-1.5 text-sm" placeholder="Or paste coordinates" value={paste} onChange={(e) => setPaste(e.target.value)} />
              <button type="button" className="btn-secondary min-h-0 px-3 py-1.5 text-sm" disabled={!paste.trim()} onClick={usePasted}>
                Use
              </button>
            </div>
          </div>
          {spot && (
            <p className="text-sm">
              <Icon name="location_on" className="text-[18px] text-covey" /> {formatCoord(spot.lat, spot.lng)}
              {course ? ` · on ${course.name}` : " · not inside a course outline"}
            </p>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setStep(1)}>
              <Icon name="arrow_back" /> Back
            </button>
            <button type="button" className="btn-primary flex-1" disabled={!spot} onClick={save}>
              <Icon name="save" /> Save covey
            </button>
          </div>
        </>
      )}
    </section>
  );
}
