"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import type { MapArea } from "./MapView";
import { propertyAreas } from "@/lib/areas";
import { boundsCenter, shapesBounds, totalAcres } from "@/lib/geo";
import { getPosition, watchPosition, type Fix } from "@/lib/gps";
import { enqueue, insertOp } from "@/lib/outbox";
import { accuracyLabel, acceptFix, closeLoop, simplifyPath, type LatLng } from "@/lib/walk";
import type { BoundaryShape, HuntAreaRow } from "@/types/database";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />,
});

type Mode = "tap" | "walk" | "here";

/**
 * Add one dove field on the spot: name it, then tap its corners on the map, walk its edge with the phone, or just
 * mark where you're standing. Saves through the outbox, so it works with no signal (managers only).
 */
export default function QuickField({ areas, onClose, onSaved }: { areas: HuntAreaRow[]; onClose: () => void; onSaved: (name: string) => void }) {
  const { property, courses, courseName, dogName } = useProperty();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>("tap");
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [fix, setFix] = useState<Fix | null>(null);
  const [walking, setWalking] = useState(false);
  const [here, setHere] = useState<Fix | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const path = useRef<LatLng[]>([]);

  // Show where you are from the start, so corners can be lined up while standing in the field.
  useEffect(() => {
    stop.current = watchPosition(
      (f) => {
        setFix(f);
        setMsg((m) => (m && /GPS|location|position/i.test(m) ? null : m));
        if (walkingRef.current && acceptFix(path.current.at(-1) ?? null, f)) {
          path.current = [...path.current, [f.lat, f.lng]];
          setDraft(path.current);
        }
      },
      (m) => setMsg(m),
    );
    return () => {
      stop.current?.();
      wake.current?.release().catch(() => {});
    };
  }, []);
  const walkingRef = useRef(false);
  walkingRef.current = walking;

  async function startWalk() {
    path.current = [];
    setDraft([]);
    setWalking(true);
    setMsg(null);
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (wl) wake.current = await wl.request("screen");
    } catch {}
  }
  function stopWalk() {
    setWalking(false);
    wake.current?.release().catch(() => {});
    wake.current = null;
    const clean = closeLoop(simplifyPath(path.current, 2));
    setDraft(clean);
    if (clean.length < 3) setMsg("Not enough of a walk to make an outline. Walk the whole edge, or tap the corners instead.");
  }
  async function markHere() {
    setMsg(null);
    try {
      setHere(await getPosition());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't get your location.");
    }
  }

  const shape: BoundaryShape | null = mode !== "here" && draft.length >= 3 && !walking ? { name: name.trim() || "Field", rings: [draft.map(([lat, lng]) => [lng, lat] as [number, number])] } : null;
  const acres = shape ? +totalAcres([shape]).toFixed(1) : null;

  const mapAreas = useMemo<MapArea[]>(
    () => [
      ...propertyAreas(property, courses),
      ...areas.filter((a) => a.boundary?.length).map((a) => ({ id: `dove:${a.id}`, label: a.name, color: "#e0a800", shapes: a.boundary!, kind: "course" as const, showLabel: true })),
    ],
    [property, courses, areas],
  );
  const start = fix ? { lat: fix.lat, lng: fix.lng } : property.lat != null && property.lng != null ? { lat: property.lat, lng: property.lng } : null;
  const ready = !!name.trim() && !walking && (mode === "here" ? !!here : !!shape);
  const taken = areas.some((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase());

  function save() {
    if (!ready) return;
    let row: Partial<HuntAreaRow>;
    if (shape) {
      const c = boundsCenter(shapesBounds([shape])!);
      row = { boundary: [{ ...shape, name: name.trim() }], acres, lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) };
    } else row = { lat: +here!.lat.toFixed(6), lng: +here!.lng.toFixed(6) };
    enqueue(
      property.id,
      insertOp(property.id, "hunt_areas", { id: crypto.randomUUID(), property_id: property.id, kind: "dove_field", name: name.trim().slice(0, 80), sort: areas.length, ...row }),
    );
    onSaved(name.trim());
  }

  const acc = fix ? accuracyLabel(fix.accuracy) : null;
  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-6">
      <div className="flex items-center gap-2">
        <Icon name="add_location_alt" className="text-2xl text-forest" />
        <h1 className="h-page flex-1">Add a dove field</h1>
        <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-sm" onClick={onClose}>
          Cancel
        </button>
      </div>
      <input className="input text-lg" placeholder="Field name, e.g. Pond field" value={name} onChange={(e) => setName(e.target.value)} aria-label="Field name" autoFocus />
      {taken && <p className="text-xs text-amber-800">You already have a field called {name.trim()}. Pick another name so scouting and work don&apos;t get mixed up.</p>}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["tap", "touch_app", "Tap corners"],
            ["walk", "directions_walk", "Walk the edge"],
            ["here", "my_location", "Just mark where I am"],
          ] as const
        ).map(([k, icon, label]) => (
          <button
            key={k}
            type="button"
            className={`chip ${mode === k ? "chip-on" : ""}`}
            disabled={walking}
            onClick={() => (setMode(k), setDraft([]), (path.current = []), setHere(null), setMsg(null))}
          >
            <Icon name={icon} className="text-[16px]" /> {label}
          </button>
        ))}
      </div>
      <p className="rounded-xl bg-forest-light p-2 text-xs text-forest-dark">
        {mode === "tap" && `Tap each corner of the field on the map, in order (${draft.length} so far). The blue dot is you.`}
        {mode === "walk" && (walking ? `Walking: ${draft.length} points. Keep the screen on and go all the way around, then tap Done walking.` : "Stand at a corner, tap Start walking, and walk the whole edge back to where you started.")}
        {mode === "here" && "Saves the field as a spot on the map. You can draw its outline later from Set up → Stands."}
      </p>
      {acc && (mode === "walk" || mode === "here") && <p className={`text-xs ${acc.good ? "text-forest-dark" : "text-amber-800"}`}>GPS {acc.text}</p>}
      <MapView
        className="h-[52vh] min-h-[300px]"
        marks={[]}
        courseName={courseName}
        dogName={dogName}
        areas={mapAreas}
        fix={fix}
        draft={mode === "here" ? (here ? [[here.lat, here.lng]] : undefined) : draft}
        draftOpen={walking}
        onMapClick={mode === "tap" ? (lat, lng) => setDraft((d) => [...d, [lat, lng]]) : undefined}
        home={start}
        homeLabel="Here"
        fitKey={`quick-field:${!!fix}`}
        showLegend={false}
      />
      {msg && <p className="text-xs text-amber-800">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        {mode === "tap" && (
          <button type="button" className="btn-secondary flex-1 text-sm" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>
            <Icon name="undo" /> Undo corner
          </button>
        )}
        {mode === "walk" &&
          (walking ? (
            <button type="button" className="btn-primary flex-1 text-sm" onClick={stopWalk}>
              <Icon name="stop" /> Done walking
            </button>
          ) : (
            <button type="button" className="btn-secondary flex-1 text-sm" onClick={startWalk}>
              <Icon name="directions_walk" /> {draft.length ? "Walk it again" : "Start walking"}
            </button>
          ))}
        {mode === "here" && (
          <button type="button" className="btn-secondary flex-1 text-sm" onClick={markHere}>
            <Icon name="my_location" /> {here ? "Mark again" : "Mark where I am"}
          </button>
        )}
      </div>
      <button type="button" className="btn-primary h-12 w-full" disabled={!ready || taken} onClick={save}>
        <Icon name="check" /> Save {name.trim() || "field"}
        {acres ? ` · ${acres} ac` : ""}
      </button>
      <p className="text-center text-xs text-bark">Saves on this phone and uploads when there&apos;s signal.</p>
    </div>
  );
}
