"use client";

import { sightingTally, speciesInfo, tallyText } from "@/lib/species";
import { isHunterPlace } from "@/lib/places";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/Icon";
import OfflineMaps from "@/components/OfflineMaps";
import { useProperty } from "@/components/PropertyProvider";
import { CourseSelect, ErrorNote, OfflineNote, PageHeader } from "@/components/ui";
import StreakCard from "@/components/StreakCard";
import { useCounts, useDoveShoots, useHabitat, useHuntAreas, useMarks } from "@/components/useCounts";
import { CROPS, standCount } from "@/lib/huntAreas";
import { useCachedQuery } from "@/components/useCachedQuery";
import { useHunts } from "@/components/useHunts";
import type { ExtraPoint, MapArea, MapTrack } from "@/components/MapView";
import { formatAcres, propertyAreas } from "@/lib/areas";
import { NOTE_CATEGORIES, isNoteCategory, scoutTitle } from "@/lib/scouting";
import { ALL } from "@/lib/data";
import { watchPosition, type Fix } from "@/lib/gps";
import { HABITAT_KINDS, workAcres } from "@/lib/habitat";
import { DEFAULT_LAYERS, LAYERS, inRange, parseLayers, rangeFor, type DateRange, type LayerKey, type Layers, type RangePreset } from "@/lib/layers";
import { formatDate, todayISO } from "@/lib/seasons";
import type { DogTrackRow, HuntAreaRow } from "@/types/database";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />,
});

/** Saved per device (not cleared at sign-out: it's a viewing preference, not data). */
const PREFS_KEY = "coveytracker:map-layers";
/** Same brown as MapView's covey-count dots (kept here so the map code stays in its own lazy-loaded chunk). */
const COUNT_COLOR = "#7a5c2e";
const TRACK_COLORS = ["#ffd400", "#ff4fd8", "#00e5ff", "#9dff00", "#ff8c1a", "#b58cff"];
const RANGES: [RangePreset, string][] = [
  ["season", "This season"],
  ["last30", "Last 30 days"],
  ["lastSeason", "Last season"],
  ["all", "All time"],
  ["custom", "Pick dates"],
];

const DOVE_COLOR = "#e0a800";
const STAND_COLOR = "#8a6d1f";
const fieldLabel = (f: HuntAreaRow) =>
  [f.name, f.crops.map((c) => CROPS[c as keyof typeof CROPS]?.label ?? c).join(" + "), standCount(f) ? `${standCount(f)} stands` : ""].filter(Boolean).join(" · ");

export default function MapPage() {
  const { sb, property, courses, dogs, courseName, dogName } = useProperty();
  const [course, setCourse] = useState(ALL);
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [preset, setPreset] = useState<RangePreset>("season");
  const [custom, setCustom] = useState<DateRange>({ from: null, to: null });
  const [panel, setPanel] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);

  // Remember layers and time range on this device.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      setLayers(parseLayers(raw));
      const p = raw ? (JSON.parse(raw).range as RangePreset | undefined) : undefined;
      if (p && RANGES.some(([k]) => k === p) && p !== "custom") setPreset(p);
    } catch {}
  }, []);
  const savePrefs = (next: Layers, range: RangePreset) => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...next, range }));
    } catch {}
  };
  const toggle = (k: LayerKey) =>
    setLayers((cur) => {
      const next = { ...cur, [k]: !cur[k] };
      savePrefs(next, preset);
      return next;
    });
  const choose = (p: RangePreset) => {
    setPreset(p);
    savePrefs(layers, p);
  };

  const range = useMemo(() => rangeFor(preset, todayISO(), custom), [preset, custom]);
  const { marks: loaded, error, offline, reload } = useMarks(ALL);
  const { counts } = useCounts(ALL);
  const { work } = useHabitat();
  const { areas: doveFields } = useHuntAreas("dove_field");
  const fields = doveFields ?? [];
  const { shoots: dove } = useDoveShoots();
  const { hunts } = useHunts(ALL);
  // Anything logged on the property counts toward the weekly record (shown under the map).
  const recordDates = useMemo(
    () => [
      ...(hunts ?? []).map((h) => h.date),
      ...(loaded ?? []).map((m) => m.timestamp),
      ...(counts ?? []).map((c) => c.date),
      ...(work ?? []).filter((w) => w.status === "done").map((w) => w.date),
      ...(dove ?? []).map((d) => d.date),
    ],
    [hunts, loaded, counts, work, dove],
  );
  const tracksQ = useCachedQuery<DogTrackRow[]>(layers.routes ? `routes:${property.id}` : null, async () => {
    const { data, error } = await sb.from("dog_tracks").select("*").eq("property_id", property.id).order("created_at");
    if (error) throw error;
    return (data ?? []) as DogTrackRow[];
  });

  // Live updates: marks dropped by anyone in the field appear without reloading the page.
  useEffect(() => {
    const channel = sb
      .channel(`marks:${property.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "gps_marks", filter: `property_id=eq.${property.id}` }, () => reload())
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [sb, property.id, reload]);

  useEffect(() => watchPosition(setFix), []);

  const onCourse = (id: string | null) => course === ALL || id === course;
  const marks = useMemo(
    () => (loaded ?? []).filter((m) => inRange(m.timestamp, range) && onCourse(m.course_id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, range, course],
  );
  const coveys = marks.filter((m) => m.type === "covey");
  const contacts = marks.filter((m) => m.type === "contact");
  const notes = marks.filter((m) => m.type === "scout");
  const sightings = marks.filter((m) => m.type === "sighting");
  const shownCounts = (counts ?? []).filter((c) => c.lat != null && c.lng != null && inRange(c.date, range) && onCourse(c.course_id));
  const shownWork = (work ?? []).filter((w) => w.area?.length && inRange(w.date, range) && onCourse(w.course_id));
  const huntDate = useMemo(() => new Map((hunts ?? []).map((h) => [h.id, h.date])), [hunts]);
  const huntCourse = useMemo(() => new Map((hunts ?? []).map((h) => [h.id, h.course_id])), [hunts]);
  const shownTracks = (tracksQ.data ?? []).filter((t) => inRange(huntDate.get(t.hunt_id) ?? t.started_at ?? t.created_at, range) && onCourse(huntCourse.get(t.hunt_id) ?? null));

  const areas = useMemo<MapArea[]>(() => {
    const out = propertyAreas(property, courses).filter((a) =>
      a.kind === "property" ? layers.parcels : layers.courses && (course === ALL || a.id === `course:${course}`),
    );
    if (layers.work)
      for (const w of shownWork)
        out.push({
          id: `work:${w.id}`,
          label: `${HABITAT_KINDS[w.kind].label}${w.status === "planned" ? " (planned)" : ""} · ${formatDate(w.date)} · ${formatAcres(workAcres(w))}`,
          color: HABITAT_KINDS[w.kind].color,
          shapes: w.area!,
          kind: "work",
          dashed: w.status === "planned",
        });
    // A field made from a course or parcel sits on it: its name is already labeled there.
    const taken = new Set(out.map((a) => a.label.split(" · ")[0].trim().toLowerCase()));
    if (layers.dove)
      for (const f of fields)
        if (f.boundary?.length)
          out.push({ id: `dove:${f.id}`, label: fieldLabel(f), color: DOVE_COLOR, shapes: f.boundary, kind: "course", showLabel: !taken.has(f.name.trim().toLowerCase()) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property, courses, layers, course, work, range, doveFields]);

  const points = useMemo<ExtraPoint[]>(() => {
    const out: ExtraPoint[] = [];
    if (layers.scout)
      for (const m of notes)
        out.push({
          id: m.id,
          lat: m.lat,
          lng: m.lng,
          title: scoutTitle(m),
          lines: [new Date(m.timestamp).toLocaleString(), ...(m.notes ? [m.notes] : [])],
          color: NOTE_CATEGORIES[isNoteCategory(m.category) ? m.category : "other"].color,
        });
    if (layers.counts)
      for (const c of shownCounts)
        out.push({
          id: `count:${c.id}`,
          lat: c.lat!,
          lng: c.lng!,
          title: `Covey count · ${c.coveys_heard} heard`,
          lines: [formatDate(c.date), courseName(c.course_id), `About ${c.estimated_birds} birds`],
          color: COUNT_COLOR,
        });
    if (layers.dove)
      for (const f of fields) {
        for (const st of f.stands)
          out.push({ id: `stand:${f.id}:${st.n}`, lat: st.lat, lng: st.lng, title: `${f.name} · Stand ${st.n}`, lines: [], color: STAND_COLOR });
        if (!f.boundary?.length && !f.stands.length && f.lat != null && f.lng != null)
          out.push({ id: `dove:${f.id}`, lat: f.lat, lng: f.lng, title: fieldLabel(f), lines: [], color: DOVE_COLOR });
      }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, loaded, counts, range, course, doveFields]);

  const tracks = useMemo<MapTrack[]>(() => {
    if (!layers.routes) return [];
    const many = shownTracks.length > 4;
    return shownTracks.map((t) => ({
      id: t.id,
      label: `${t.dog_id ? dogName(t.dog_id) : "Your route"} · ${formatDate(huntDate.get(t.hunt_id) ?? (t.started_at ?? t.created_at).slice(0, 10))}`,
      color: t.dog_id ? TRACK_COLORS[Math.max(0, dogs.findIndex((d) => d.id === t.dog_id)) % TRACK_COLORS.length] : "#ffffff",
      points: t.points.map(([lng, lat]) => [lat, lng] as [number, number]),
      showLabel: !many,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.routes, tracksQ.data, range, course, dogs]);

  const markLayer = marks.filter((m) => (m.type === "covey" && layers.coveys) || (m.type === "contact" && layers.contacts) || (m.type === "sighting" && layers.game));
  const countOf: Record<LayerKey, number | null> = {
    parcels: (property.boundary ?? []).filter((p) => p.rings?.[0]?.length).length,
    courses: courses.filter((c) => c.boundary?.length && onCourse(c.id)).length,
    work: shownWork.length,
    coveys: coveys.length,
    contacts: contacts.length,
    routes: layers.routes ? shownTracks.length : null,
    counts: shownCounts.length,
    scout: notes.length,
    game: sightings.length,
    dove: fields.length,
  };
  const onCount = LAYERS.filter((l) => layers[l.key]).length;

  return (
    <>
      <PageHeader title="Covey map" icon="map">
        <CourseSelect value={course} onChange={setCourse} allowAll className="w-auto py-2 text-sm" />
      </PageHeader>
      <ErrorNote error={error} />
      <OfflineNote show={offline} />

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" className={`chip ${panel ? "chip-on" : ""}`} aria-expanded={panel} onClick={() => setPanel((v) => !v)}>
          <Icon name="layers" className="text-[18px]" /> Layers · {onCount}
        </button>
        <select className="input w-auto py-1.5 text-sm" aria-label="Time range" value={preset} onChange={(e) => choose(e.target.value as RangePreset)}>
          {RANGES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {preset === "custom" && (
          <span className="flex items-center gap-1 text-sm">
            <input type="date" className="input w-auto py-1 text-sm" aria-label="From" value={custom.from ?? ""} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value || null }))} />
            <span className="text-bark">to</span>
            <input type="date" className="input w-auto py-1 text-sm" aria-label="To" value={custom.to ?? ""} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value || null }))} />
          </span>
        )}
        <span className="text-xs text-bark">
          {coveys.length} covey{coveys.length === 1 ? "" : "s"} · {contacts.length} contact{contacts.length === 1 ? "" : "s"}
          {sightings.length > 0 && ` · ${tallyText(sightingTally(sightings))}`}
        </span>
      </div>

      {panel && (
        <section className="card mb-3 p-3" aria-label="Map layers">
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {LAYERS.map((l) => (
              <li key={l.key} className="min-w-0">
                <button
                  type="button"
                  aria-pressed={layers[l.key]}
                  onClick={() => toggle(l.key)}
                  className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm ${
                    layers[l.key] ? "border-forest bg-forest-light" : "border-line"
                  }`}
                >
                  <Swatch k={l.key} />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{l.label}</span>
                    {countOf[l.key] != null && <span className="text-bark"> · {countOf[l.key]}</span>}
                    <span className="block truncate text-xs text-bark">{l.hint}</span>
                  </span>
                  <Icon name={layers[l.key] ? "visibility" : "visibility_off"} className={layers[l.key] ? "text-forest" : "text-bark"} />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-bark">Dots, routes and habitat work follow the time range; outlines always show. Your choices are remembered on this device.</p>
        </section>
      )}

      <MapView
        homeLabel={isHunterPlace(property) ? "Center" : undefined}
        className="h-[calc(100dvh-330px)] min-h-[320px] md:h-[calc(100dvh-240px)]"
        marks={markLayer}
        extraPoints={points}
        tracks={tracks}
        fix={fix}
        courseName={courseName}
        dogName={dogName}
        areas={areas}
        showLegend={false}
        home={property.lat != null && property.lng != null ? { lat: property.lat, lng: property.lng } : null}
        fitKey={`${property.id}|${course}`}
      />
      {(loaded || hunts) && (
        <div className="mt-3">
          <StreakCard dates={recordDates} />
        </div>
      )}
      <OfflineMaps />
    </>
  );
}

/** A small key for each layer, drawn in that layer's own look. */
function Swatch({ k }: { k: LayerKey }) {
  const box = "h-4 w-4 shrink-0 rounded";
  if (k === "parcels") return <span className={`${box} border-[3px] border-ink/70 bg-white`} />;
  if (k === "courses") return <span className={`${box} border-2 border-[#c9a400] bg-[#ffe066]/50`} />;
  if (k === "work") return <span className={`${box} border-2 border-dashed border-[#e8590c] bg-[#e8590c]/30`} />;
  if (k === "coveys")
    return (
      <span className="flex shrink-0 gap-0.5">
        <span className="h-3 w-3 rounded-full bg-covey" />
        <span className="h-3 w-3 rounded-full border-2 border-covey bg-white" />
        <span className="h-3 w-3 rounded-full border-2 border-ink bg-covey" />
      </span>
    );
  if (k === "contacts") return <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-contact" />;
  if (k === "routes") return <span className="h-1.5 w-5 shrink-0 rounded-full bg-[#ffd400] ring-1 ring-ink/40" />;
  if (k === "game")
    return (
      <span className="flex shrink-0 gap-0.5">
        <span className="h-3 w-3 rounded-full" style={{ background: speciesInfo("woodcock").color }} />
        <span className="h-3 w-3 rounded-full" style={{ background: speciesInfo("turkey").color }} />
        <span className="h-3 w-3 rounded-full" style={{ background: speciesInfo("coyote").color }} />
      </span>
    );
  if (k === "counts") return <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: COUNT_COLOR }} />;
  return <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-forest" />;
}
