"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { ErrorNote } from "./ui";
import type { ExtraPoint, MapArea } from "./MapView";
import { readBoundaryFile } from "@/lib/boundaryFiles";
import { errorMessage } from "@/lib/data";
import { boundsCenter, shapeAcres, shapesBounds, totalAcres } from "@/lib/geo";
import {
  CROP_ORDER,
  CROPS,
  mappedCandidates,
  nextOpener,
  plantingWindow,
  PREP_PREFIX,
  parseFieldTable,
  prepPlan,
  readyText,
  readyWindow,
  setupSteps,
  short,
  standCount,
  type ParsedField,
} from "@/lib/huntAreas";
import { enqueue, insertOp } from "@/lib/outbox";
import { seasonForDate, todayISO } from "@/lib/seasons";
import type { BoundaryShape, HabitatWorkRow, HuntAreaRow } from "@/types/database";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />,
});

const STEPS = [
  { key: "fields", label: "Fields", icon: "grass" },
  { key: "stands", label: "Stands", icon: "location_on" },
  { key: "crops", label: "Crops & prep", icon: "agriculture" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

const SAMPLE = "Field\tAcres\tPlanted\tHunters\nUpper field\t4\tMillet\t5\nCreek field\t1.5\tSunflower\t3";
const FIELD_COLOR = "#e0a800";

/**
 * "Set up your dove fields": a three-step walkthrough a club does itself. Fields (paste a table from a spreadsheet,
 * add one at a time, or upload a Google Earth / GPX file), stands (a count, or numbered pins dropped on the map, plus
 * an optional outline), then crop and planting date with the usual prep steps added to the work plan.
 * Every step can be skipped and picked up later; writes go straight to the server (managers only).
 */
export default function DoveSetup({
  areas,
  work,
  reload,
  onClose,
  start,
}: {
  areas: HuntAreaRow[];
  work: HabitatWorkRow[];
  reload: () => void;
  onClose: () => void;
  start?: StepKey;
}) {
  const { sb, property } = useProperty();
  const progress = setupSteps(areas);
  const [step, setStep] = useState<StepKey>(start ?? progress.find((s) => !s.done)?.key ?? "fields");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // A first-timer sees what they're about to build before step 1; "Done" ends on a summary with what to do next.
  const [stage, setStage] = useState<"intro" | "steps" | "finish">(!areas.length && !start ? "intro" : "steps");
  const idx = STEPS.findIndex((s) => s.key === step);

  async function run(what: () => Promise<void>, done?: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await what();
      reload();
      if (done) setNote(done);
    } catch (e) {
      const m = errorMessage(e);
      setError(
        /hunt_areas/.test(m) && /does not exist|schema cache/i.test(m)
          ? "The database needs a one-time update for dove fields (migration 20261226_hunt_areas). Ask your CoveyTracker contact."
          : /fetch|network|load failed/i.test(m)
            ? "No signal right now. Setup saves online; try again when you're back in range."
            : m,
      );
    } finally {
      setBusy(false);
    }
  }

  const insertAreas = (rows: Partial<HuntAreaRow>[]) =>
    run(async () => {
      const { error } = await sb.from("hunt_areas").insert(rows.map((r, i) => ({ property_id: property.id, kind: "dove_field" as const, sort: areas.length + i, ...r, name: r.name! })));
      if (error) throw error;
    }, `${rows.length} field${rows.length === 1 ? "" : "s"} added.`);

  const updateArea = (id: string, patch: Partial<HuntAreaRow>, done?: string) =>
    run(async () => {
      const { data, error } = await sb.from("hunt_areas").update(patch).eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Only an owner or manager can change fields.");
    }, done);

  const removeArea = (a: HuntAreaRow) =>
    confirm(`Remove ${a.name}? Its scouting and prep records stay, without the field.`) &&
    run(async () => {
      const { error } = await sb.from("hunt_areas").delete().eq("id", a.id);
      if (error) throw error;
    }, `${a.name} removed.`);

  if (stage === "intro") return <Intro onStart={() => setStage("steps")} onClose={onClose} />;
  if (stage === "finish") return <Finish areas={areas} work={work} onClose={onClose} onBack={() => setStage("steps")} />;

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-6">
      <div className="flex items-center gap-2">
        <Icon name="flutter_dash" className="text-2xl text-forest" />
        <h1 className="h-page flex-1">Set up dove fields</h1>
        <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-sm" onClick={onClose}>
          Close
        </button>
      </div>
      <ol className="grid grid-cols-3 gap-1.5">
        {STEPS.map((s, i) => {
          const done = progress.find((p) => p.key === s.key)?.done;
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => setStep(s.key)}
                className={`flex w-full items-center gap-1.5 rounded-xl border px-2 py-2 text-left text-xs font-semibold ${step === s.key ? "border-forest bg-forest-light text-forest-dark" : "border-line bg-white text-bark"}`}
              >
                <Icon name={done ? "check_circle" : s.icon} fill={done} className={`text-[18px] ${done ? "text-forest" : ""}`} />
                <span>
                  {i + 1}. {s.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <ErrorNote error={error} />
      {note && (
        <p className="flex items-center gap-2 rounded-xl bg-forest-light p-2 text-sm text-forest-dark">
          <Icon name="check_circle" /> {note}
        </p>
      )}

      {step === "fields" && <FieldsStep areas={areas} busy={busy} onAdd={insertAreas} onUpdate={updateArea} onRemove={removeArea} />}
      {step === "stands" && <StandsStep areas={areas} busy={busy} onUpdate={updateArea} />}
      {step === "crops" && (
        <CropsStep
          areas={areas}
          work={work}
          busy={busy}
          onSave={(a, patch, steps) =>
            run(async () => {
              const { data, error } = await sb.from("hunt_areas").update(patch).eq("id", a.id).select("id");
              if (error) throw error;
              if (!data?.length) throw new Error("Only an owner or manager can change fields.");
              const today = todayISO();
              // Prep jobs go through the outbox like all habitat work; earlier dates are saved as done.
              if (steps.length)
                enqueue(
                  property.id,
                  ...steps.map((s) =>
                    insertOp(property.id, "habitat_work", {
                      id: crypto.randomUUID(),
                      property_id: property.id,
                      date: s.date,
                      season: seasonForDate(s.date),
                      kind: s.kind,
                      status: s.date <= today ? "done" : "planned",
                      acres: a.acres ?? null,
                      area: a.boundary?.length ? a.boundary : null,
                      lat: a.lat,
                      lng: a.lng,
                      parcel_id: null,
                      course_id: null,
                      area_id: a.id,
                      notes: `${PREP_PREFIX}${s.label}\n${a.name}`,
                    }),
                  ),
                );
            }, `${a.name} saved${steps.length ? ` with ${steps.length} prep steps` : ""}.`)
          }
        />
      )}

      <div className="flex gap-3">
        {idx > 0 && (
          <button type="button" className="btn-secondary flex-1" onClick={() => setStep(STEPS[idx - 1].key)}>
            <Icon name="arrow_back" /> Back
          </button>
        )}
        {idx < STEPS.length - 1 ? (
          <button type="button" className="btn-primary flex-1" onClick={() => setStep(STEPS[idx + 1].key)} disabled={!areas.length}>
            Next: {STEPS[idx + 1].label} <Icon name="arrow_forward" />
          </button>
        ) : (
          <button type="button" className="btn-primary flex-1" onClick={() => setStage("finish")}>
            <Icon name="check" /> Done
          </button>
        )}
      </div>
      <p className="text-center text-xs text-bark">Each step saves as you go. Leave any time and pick up where you left off from the Dove page.</p>
    </div>
  );
}

// ── Step 1: fields ───────────────────────────────────────────────────────────

function FieldsStep({
  areas,
  busy,
  onAdd,
  onUpdate,
  onRemove,
}: {
  areas: HuntAreaRow[];
  busy: boolean;
  onAdd: (rows: Partial<HuntAreaRow>[]) => void;
  onUpdate: (id: string, patch: Partial<HuntAreaRow>, done?: string) => void;
  onRemove: (a: HuntAreaRow) => void;
}) {
  const { property, courses } = useProperty();
  const candidates = useMemo(() => mappedCandidates(property.boundary, courses, areas), [property.boundary, courses, areas]);
  const [how, setHow] = useState<"map" | "paste" | "one" | "file">(candidates.length && !areas.length ? "map" : areas.length ? "one" : "paste");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [text, setText] = useState("");
  const [one, setOne] = useState({ name: "", acres: "" });
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const parsed = useMemo(() => parseFieldTable(text), [text]);
  const byName = (n: string) => areas.find((a) => a.name.trim().toLowerCase() === n.trim().toLowerCase());

  function fromParsed(f: ParsedField): Partial<HuntAreaRow> {
    return {
      name: f.name,
      ...(f.acres != null ? { acres: f.acres } : {}),
      ...(f.crops.length ? { crops: f.crops } : {}),
      ...(f.stands != null ? { stand_count: f.stands } : {}),
      ...(f.electricFence != null ? { electric_fence: f.electricFence } : {}),
      ...(f.burn != null ? { burn: f.burn } : {}),
    };
  }

  function addPasted() {
    const fresh = parsed.fields.filter((f) => !byName(f.name));
    // Same name as a field already set up: update it instead of adding a second one.
    for (const f of parsed.fields.filter((x) => byName(x.name))) onUpdate(byName(f.name)!.id, fromParsed(f));
    if (fresh.length) onAdd(fresh.map(fromParsed));
    setText("");
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFileMsg(null);
    try {
      const shapes = (await readBoundaryFile(file)).filter((s) => s.rings.length);
      if (!shapes.length) return setFileMsg(`No outlines found in ${file.name}. Draw them on the next step instead.`);
      const fresh: Partial<HuntAreaRow>[] = [];
      for (const s of shapes) {
        const c = boundsCenter(shapesBounds([s])!);
        const geo = { boundary: [s], acres: +shapeAcres(s).toFixed(1), lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) };
        const match = byName(s.name);
        if (match) onUpdate(match.id, { boundary: geo.boundary, lat: geo.lat, lng: geo.lng, ...(match.acres == null ? { acres: geo.acres } : {}) });
        else fresh.push({ name: s.name || `Field ${areas.length + fresh.length + 1}`, ...geo });
      }
      if (fresh.length) onAdd(fresh);
      setFileMsg(`${shapes.length} outline${shapes.length === 1 ? "" : "s"} read from ${file.name}. Fields with the same name got their outline.`);
    } catch (err) {
      setFileMsg(`Couldn't read ${file.name}: ${errorMessage(err)}`);
    }
  }

  return (
    <section className="card space-y-3">
      <h2 className="h-section">Your dove fields</h2>
      <p className="text-sm text-bark">Add each field you hunt. Name and acres are enough to start; outlines, stands and crops come next.</p>
      <Why>
        Acres set how much seed and prep each field takes, and an outline lets the app match scouting, prep work and shoots to the
        right field by where you stand. Fields you rest between hunts still belong here: their scouting shows when to bring them back.
      </Why>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ...(candidates.length || how === "map" ? ([["map", "map", "From your map"]] as const) : []),
            ["paste", "content_paste", "Paste a table"],
            ["one", "add", "Add one"],
            ["file", "upload_file", "Map file"],
          ] as const
        ).map(([k, icon, label]) => (
          <button key={k} type="button" className={`chip ${how === k ? "chip-on" : ""}`} onClick={() => setHow(k)}>
            <Icon name={icon} className="text-[16px]" /> {label}
          </button>
        ))}
      </div>

      {how === "map" && (
        <div className="space-y-2">
          <p className="text-xs text-bark">
            Parcels and courses you&apos;ve already outlined. Tick the ones you shoot doves on; each comes in with its outline and acres.
          </p>
          {candidates.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {candidates.map((c) => (
                <li key={c.key}>
                  <label className="flex items-center gap-2 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={chosen.has(c.key)}
                      onChange={() =>
                        setChosen((x) => {
                          const n = new Set(x);
                          if (n.has(c.key)) n.delete(c.key);
                          else n.add(c.key);
                          return n;
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 font-semibold">{c.name}</span>
                    <span className="text-xs text-bark">
                      {c.from === "parcel" ? "Parcel" : "Course"} · {c.acres} ac
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-bark">Everything outlined is already a field.</p>
          )}
          <button
            type="button"
            className="btn-primary w-full"
            disabled={busy || !chosen.size}
            onClick={() => {
              onAdd(candidates.filter((c) => chosen.has(c.key)).map((c) => ({ name: c.name, boundary: c.boundary, acres: c.acres, lat: c.lat, lng: c.lng })));
              setChosen(new Set());
            }}
          >
            <Icon name="playlist_add" /> Add {chosen.size || ""} field{chosen.size === 1 ? "" : "s"}
          </button>
        </div>
      )}

      {how === "paste" && (
        <div className="space-y-2">
          <p className="text-xs text-bark">
            Copy the rows from your spreadsheet (Excel, Google Sheets, Numbers) and paste them here, header row included. Columns we
            read: Field, Acres, Crop or Planted, Hunters or Stands, Electric fence, Burn. Any order; others are ignored.
          </p>
          <textarea className="input font-mono text-xs" rows={5} placeholder={SAMPLE} value={text} onChange={(e) => setText(e.target.value)} aria-label="Field table" />
          {parsed.fields.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-xs">
                <thead className="bg-sand text-left text-bark">
                  <tr>
                    <th className="px-2 py-1">Field</th>
                    <th className="px-2 py-1">Acres</th>
                    <th className="px-2 py-1">Crop</th>
                    <th className="px-2 py-1">Stands</th>
                    <th className="px-2 py-1" />
                  </tr>
                </thead>
                <tbody>
                  {parsed.fields.map((f, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-2 py-1 font-semibold">{f.name}</td>
                      <td className="px-2 py-1">{f.acres ?? "–"}</td>
                      <td className="px-2 py-1">{f.crops.map((c) => CROPS[c].label).join(", ") || "–"}</td>
                      <td className="px-2 py-1">{f.stands ?? "–"}</td>
                      <td className="px-2 py-1 text-bark">{byName(f.name) ? "update" : "new"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {text.trim() && (
            <p className="text-xs text-bark">
              {parsed.fields.length ? `Read ${parsed.columns.length} column${parsed.columns.length === 1 ? "" : "s"}.` : "No rows with a field name yet."}
              {parsed.skipped ? ` ${parsed.skipped} row${parsed.skipped === 1 ? "" : "s"} without a name skipped.` : ""}
            </p>
          )}
          <button type="button" className="btn-primary w-full" disabled={busy || !parsed.fields.length} onClick={addPasted}>
            <Icon name="playlist_add" /> Add {parsed.fields.length || ""} field{parsed.fields.length === 1 ? "" : "s"}
          </button>
        </div>
      )}

      {how === "one" && (
        <form
          className="grid grid-cols-[1fr_6rem] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!one.name.trim()) return;
            onAdd([{ name: one.name.trim(), ...(Number(one.acres) > 0 ? { acres: Number(one.acres) } : {}) }]);
            setOne({ name: "", acres: "" });
          }}
        >
          <input className="input" placeholder="Field name" value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} aria-label="Field name" />
          <input className="input" inputMode="decimal" placeholder="Acres" value={one.acres} onChange={(e) => setOne({ ...one, acres: e.target.value })} aria-label="Acres" />
          <button className="btn-primary col-span-2" disabled={busy || !one.name.trim()}>
            <Icon name="add" /> Add field
          </button>
        </form>
      )}

      {how === "file" && (
        <div className="space-y-2">
          <p className="text-xs text-bark">
            A Google Earth KML/KMZ, GPX or GeoJSON with your field outlines. Each named outline becomes a field (or fills in the outline
            of a field with that name).
          </p>
          <label className="btn-secondary w-full cursor-pointer">
            <Icon name="upload_file" /> Choose a file
            <input type="file" accept=".kml,.kmz,.gpx,.geojson,.json" className="hidden" onChange={onFile} />
          </label>
          {fileMsg && <p className="text-xs text-bark">{fileMsg}</p>}
        </div>
      )}

      {areas.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {areas.map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <Icon name={a.boundary?.length ? "check_circle" : "grass"} className={a.boundary?.length ? "text-forest" : "text-bark"} />
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{a.name}</span>
                <span className="text-bark">
                  {a.acres != null ? ` · ${a.acres} ac` : ""}
                  {a.crops.length ? ` · ${a.crops.map((c) => CROPS[c as keyof typeof CROPS]?.label ?? c).join(", ")}` : ""}
                  {standCount(a) ? ` · ${standCount(a)} stands` : ""}
                </span>
              </span>
              <button type="button" className="p-1 text-bark" aria-label={`Remove ${a.name}`} onClick={() => onRemove(a)}>
                <Icon name="delete" className="text-[18px]" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Step 2: stands (and outlines) on the map ─────────────────────────────────

function StandsStep({ areas, busy, onUpdate }: { areas: HuntAreaRow[]; busy: boolean; onUpdate: (id: string, patch: Partial<HuntAreaRow>, done?: string) => void }) {
  const { property, courseName, dogName } = useProperty();
  const [sel, setSel] = useState(areas[0]?.id ?? "");
  const a = areas.find((x) => x.id === sel) ?? areas[0];
  const [mode, setMode] = useState<"pins" | "outline" | null>(null);
  const [draft, setDraft] = useState<[number, number][]>([]); // [lat, lng] corners while outlining
  const mapBox = useRef<HTMLDivElement>(null);
  // On a phone the map sits below the list: bring it into view when a map mode starts.
  useEffect(() => {
    if (mode) mapBox.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode]);

  const mapAreas = useMemo<MapArea[]>(
    () =>
      areas
        .filter((x) => x.boundary?.length)
        .map((x) => ({ id: x.id, label: x.name, color: x.id === a?.id ? "#3d6e38" : FIELD_COLOR, shapes: x.boundary!, kind: "course" as const, showLabel: true })),
    [areas, a?.id],
  );
  const pins = useMemo<ExtraPoint[]>(
    () =>
      areas.flatMap((x) =>
        x.stands.map((s) => ({ id: `${x.id}-${s.n}`, lat: s.lat, lng: s.lng, title: `${x.name} · Stand ${s.n}`, lines: [], color: x.id === a?.id ? "#3d6e38" : "#8a6d1f" })),
      ),
    [areas, a?.id],
  );
  // Zoom to the chosen field's outline or stands, else to every field that has a spot.
  const focus = useMemo<[number, number][] | undefined>(() => {
    const pts = (x: HuntAreaRow): [number, number][] => [
      ...(x.boundary ?? []).flatMap((sh) => (sh.rings[0] ?? []).map(([lng, lat]) => [lat, lng] as [number, number])),
      ...x.stands.map((st) => [st.lat, st.lng] as [number, number]),
      ...(x.lat != null && x.lng != null && !x.boundary?.length ? [[x.lat, x.lng] as [number, number]] : []),
    ];
    const mine = a ? pts(a) : [];
    const all = mine.length ? mine : areas.flatMap(pts);
    return all.length ? all : undefined;
  }, [a, areas]);
  const home = a?.lat != null && a?.lng != null ? { lat: a.lat, lng: a.lng } : property.lat != null && property.lng != null ? { lat: property.lat, lng: property.lng } : null;

  if (!a) return <section className="card text-sm text-bark">Add a field first.</section>;

  function tap(lat: number, lng: number) {
    if (!a || busy) return;
    if (mode === "outline") return setDraft((d) => [...d, [lat, lng]]);
    if (mode === "pins") {
      const stands = [...a.stands, { n: a.stands.length + 1, lat: +lat.toFixed(6), lng: +lng.toFixed(6) }];
      onUpdate(a.id, { stands, stand_count: stands.length, ...(a.lat == null ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : {}) });
    }
  }

  function saveOutline() {
    if (!a || draft.length < 3) return;
    const shape: BoundaryShape = { name: a.name, rings: [draft.map(([lat, lng]) => [lng, lat] as [number, number])] };
    const c = boundsCenter(shapesBounds([shape])!);
    onUpdate(a.id, { boundary: [shape], acres: +totalAcres([shape]).toFixed(1), lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }, `${a.name} outlined.`);
    setDraft([]);
    setMode(null);
  }

  return (
    <section className="card space-y-3">
      <h2 className="h-section">Stands on each field</h2>
      <p className="text-sm text-bark">
        How many guns each field holds. Enter a number, or drop numbered stand pins on the map so everyone knows where to set up. Outlining
        the field is optional.
      </p>
      <Why>
        Put stands where doves come in, along tree lines, fence rows, dead snags and power lines at the field edge, and space them far
        enough apart that no gun shoots toward another. Numbered pins let you hand out stands on hunt day and give every guest the same
        picture of where everyone is.
      </Why>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {areas.map((x) => (
          <li key={x.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${x.id === a.id ? "bg-forest-light" : ""}`}>
            <button type="button" className="min-w-0 flex-1 text-left font-semibold" onClick={() => (setSel(x.id), setMode(null), setDraft([]))}>
              {x.name}
              <span className="block text-xs font-normal text-bark">
                {x.stands.length ? `${x.stands.length} pinned` : "No pins"} · {x.boundary?.length ? "outlined" : "no outline"}
              </span>
            </button>
            <label className="flex items-center gap-1 text-xs text-bark">
              Stands
              <input
                key={`${x.id}-${standCount(x)}`}
                type="number"
                min={0}
                max={200}
                inputMode="numeric"
                className="input w-16 py-1 text-center"
                defaultValue={standCount(x) || ""}
                disabled={x.stands.length > 0}
                aria-label={`Stands on ${x.name}`}
                onBlur={(e) => {
                  const n = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0)));
                  if (n !== (x.stand_count ?? 0)) onUpdate(x.id, { stand_count: n });
                }}
              />
            </label>
          </li>
        ))}
      </ul>

      <div ref={mapBox} className="flex scroll-mt-20 flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{a.name}:</span>
        <button type="button" className={`chip ${mode === "pins" ? "chip-on" : ""}`} onClick={() => (setMode(mode === "pins" ? null : "pins"), setDraft([]))}>
          <Icon name="add_location_alt" className="text-[16px]" /> Drop stands
        </button>
        <button type="button" className={`chip ${mode === "outline" ? "chip-on" : ""}`} onClick={() => (setMode(mode === "outline" ? null : "outline"), setDraft([]))}>
          <Icon name="draw" className="text-[16px]" /> {a.boundary?.length ? "Redraw outline" : "Draw outline"}
        </button>
      </div>
      {mode && (
        <p className="rounded-xl bg-forest-light p-2 text-xs text-forest-dark">
          {mode === "pins"
            ? `Tap the map where stand ${a.stands.length + 1} goes. Each tap adds the next number.`
            : `Tap the corners of ${a.name} in order (${draft.length} so far), then Save outline.`}
        </p>
      )}
      <MapView
        className={`h-[55vh] min-h-[320px] ${mode ? "ring-4 ring-forest" : ""}`}
        marks={[]}
        courseName={courseName}
        dogName={dogName}
        areas={mapAreas}
        extraPoints={pins}
        draft={mode === "outline" ? draft : undefined}
        onMapClick={mode ? tap : undefined}
        focus={focus}
        home={home}
        homeLabel={a.name}
        fitKey={`dove-setup:${a.id}`}
        showLegend={false}
      />
      <div className="flex flex-wrap gap-2">
        {mode === "pins" && a.stands.length > 0 && (
          <>
            <button type="button" className="btn-secondary flex-1 text-sm" disabled={busy} onClick={() => onUpdate(a.id, { stands: a.stands.slice(0, -1), stand_count: a.stands.length - 1 })}>
              <Icon name="undo" /> Remove stand {a.stands.length}
            </button>
            <button type="button" className="btn-ghost text-sm" disabled={busy} onClick={() => confirm(`Clear all stand pins on ${a.name}?`) && onUpdate(a.id, { stands: [], stand_count: 0 })}>
              Clear pins
            </button>
          </>
        )}
        {mode === "outline" && (
          <>
            <button type="button" className="btn-secondary flex-1 text-sm" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>
              <Icon name="undo" /> Undo corner
            </button>
            <button type="button" className="btn-primary flex-1 text-sm" disabled={busy || draft.length < 3} onClick={saveOutline}>
              <Icon name="check" /> Save outline
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// ── Step 3: crops, planting date and prep ────────────────────────────────────

function CropsStep({
  areas,
  work,
  busy,
  onSave,
}: {
  areas: HuntAreaRow[];
  work: HabitatWorkRow[];
  busy: boolean;
  onSave: (a: HuntAreaRow, patch: Partial<HuntAreaRow>, steps: ReturnType<typeof prepPlan>) => void;
}) {
  // Until a row is picked, the first field still missing its crop is open.
  const [picked, setOpen] = useState<string | null | undefined>(undefined);
  const open = picked === undefined ? (areas.find((a) => !a.crops.length || !a.planted_on)?.id ?? null) : picked;
  return (
    <section className="card space-y-3">
      <h2 className="h-section">Crop and planting date</h2>
      <p className="text-sm text-bark">
        Pick what&apos;s planted and when. You&apos;ll see when each field should be ready, and the usual prep steps go on your work plan
        (Conserve → Habitat), where you can change dates or mark them done.
      </p>
      <Why>
        Work back from opening day: millet needs about 60–90 days to make seed, sunflowers and sorghum 90–110, corn 100–120. Mowing,
        disking or burning strips of a planted crop puts seed on the ground for doves; scattering extra grain or seed is baiting.
        Waterfowl rules are stricter, so check your state&apos;s regulations guide.
      </Why>
      <ul className="space-y-2">
        {areas.map((a) => (
          <CropRow key={a.id} area={a} hasPrep={work.some((w) => w.area_id === a.id)} open={open === a.id} onOpen={() => setOpen(open === a.id ? null : a.id)} busy={busy} onSave={onSave} />
        ))}
      </ul>
    </section>
  );
}

function CropRow({
  area,
  hasPrep,
  open,
  onOpen,
  busy,
  onSave,
}: {
  area: HuntAreaRow;
  hasPrep: boolean;
  open: boolean;
  onOpen: () => void;
  busy: boolean;
  onSave: (a: HuntAreaRow, patch: Partial<HuntAreaRow>, steps: ReturnType<typeof prepPlan>) => void;
}) {
  const [crops, setCrops] = useState<string[]>(area.crops);
  const [planted, setPlanted] = useState(area.planted_on ?? "");
  const [burn, setBurn] = useState<boolean | null>(area.burn);
  const [addPrep, setAddPrep] = useState(!hasPrep);
  const today = todayISO();
  const win = readyWindow(crops, planted || null);
  const steps = planted ? prepPlan(crops, planted, burn) : [];
  const opener = nextOpener(planted || today);
  const plantWin = plantingWindow(crops, opener);
  const late = !!plantWin && !!planted && planted > plantWin.to;
  const set = area.crops.length > 0 && !!area.planted_on;

  return (
    <li className="rounded-xl border border-line">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={onOpen}>
        <Icon name={set ? "check_circle" : "agriculture"} className={set ? "text-forest" : "text-bark"} />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{area.name}</span>
          <span className="block text-xs text-bark">
            {set
              ? `${area.crops.map((c) => CROPS[c as keyof typeof CROPS]?.label ?? c).join(", ")} · planted ${short(area.planted_on!)}${readyWindow(area.crops, area.planted_on) ? ` · ${readyText(readyWindow(area.crops, area.planted_on), today)}` : ""}`
              : "Not set yet"}
          </span>
        </span>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-bark" />
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-3">
          <div>
            <span className="label">Planted</span>
            <div className="flex flex-wrap gap-2">
              {CROP_ORDER.map((c) => (
                <button key={c} type="button" className={`chip ${crops.includes(c) ? "chip-on" : ""}`} onClick={() => setCrops((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}>
                  {CROPS[c].label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor={`pl-${area.id}`}>
                Planting date
              </label>
              <input id={`pl-${area.id}`} type="date" className="input" value={planted} onChange={(e) => setPlanted(e.target.value)} />
            </div>
            <div>
              <span className="label">Before the hunt</span>
              <div className="flex gap-1.5">
                <button type="button" className={`chip ${burn === true ? "chip-on" : ""}`} onClick={() => setBurn(true)}>
                  Burn
                </button>
                <button type="button" className={`chip ${burn === false ? "chip-on" : ""}`} onClick={() => setBurn(false)}>
                  Mow
                </button>
              </div>
            </div>
          </div>
          {win && <p className="text-sm text-forest-dark">Seed should be ready {short(win.from)}–{short(win.to)}.</p>}
          {plantWin && (
            <p className={`text-xs ${late ? "rounded-lg bg-[#fdf3d0] p-2 text-[#5c4a12]" : "text-bark"}`}>
              {late ? "May not make seed by " : "For a "}
              {short(opener)}
              {late ? `: planted after ${short(plantWin.to)}. It can still carry a later split.` : ` opener, plant ${short(plantWin.from)}–${short(plantWin.to)}.`}{" "}
              Many states open dove season Sep 1; check yours.
            </p>
          )}
          {steps.length > 0 && (
            <label className="block rounded-xl bg-sand p-2 text-xs">
              <span className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={addPrep} onChange={(e) => setAddPrep(e.target.checked)} />
                {hasPrep ? "Add these prep steps again" : "Add the usual prep steps to the work plan"}
              </span>
              {addPrep && (
                <ul className="mt-1 space-y-0.5 pl-6 text-bark">
                  {steps.map((s) => (
                    <li key={s.key}>
                      {short(s.date)} · {s.label}
                      {s.date <= today ? " (saved as done)" : ""}
                    </li>
                  ))}
                </ul>
              )}
            </label>
          )}
          <button
            type="button"
            className="btn-primary w-full"
            disabled={busy || !crops.length || !planted}
            onClick={() => onSave(area, { crops, planted_on: planted, burn }, addPrep ? steps : [])}
          >
            <Icon name="save" /> Save {area.name}
          </button>
        </div>
      )}
    </li>
  );
}

// ── Before step 1, and after the last ────────────────────────────────────────

function Intro({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  const what = [
    ["grass", "Your fields", "Paste them from a spreadsheet, pick parcels you've already outlined, or add them one by one."],
    ["location_on", "Stands", "How many guns each field holds, or numbered pins on the map so everyone knows where to set up."],
    ["agriculture", "Crops & prep", "Planting dates tell you when seed is ready, and the usual burndown, mowing and strip work goes on the work plan."],
  ] as const;
  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-6">
      <div className="flex items-center gap-2">
        <Icon name="flutter_dash" className="text-2xl text-forest" />
        <h1 className="h-page flex-1">Dove fields</h1>
        <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-sm" onClick={onClose}>
          Not now
        </button>
      </div>
      <section className="card space-y-3">
        <p className="text-sm">
          Set up the fields you shoot and the Dove page becomes your board: what&apos;s planted, when it&apos;s ready, the next prep job, and
          what scouting shows on each field before a hunt.
        </p>
        <ol className="space-y-3">
          {what.map(([icon, title, detail], i) => (
            <li key={title} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest-light text-forest">
                <Icon name={icon} />
              </span>
              <span className="text-sm">
                <span className="font-semibold">
                  {i + 1}. {title}
                </span>
                <span className="block text-bark">{detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="rounded-xl border border-line bg-sand p-3 text-xs" aria-label="Example field card">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Upper field · 4 ac</span>
            <span className="rounded-full bg-[#fdf3d0] px-2 py-0.5 font-semibold text-[#8a6d1f]">Millet</span>
          </div>
          <p className="mt-1 text-bark">Ready Aug 11–31 · 5 stands · Next: mow strips Aug 15</p>
          <p className="text-bark">Scouted Aug 20: 60 doves, feeding · up 25%</p>
        </div>
        <p className="flex items-center gap-2 text-xs text-bark">
          <Icon name="schedule" className="text-[16px]" /> About 5 minutes. If you keep a field spreadsheet, have it open. Each step saves as
          you go; skip anything and come back later.
        </p>
      </section>
      <button type="button" className="btn-primary w-full" onClick={onStart}>
        Start with your fields <Icon name="arrow_forward" />
      </button>
    </div>
  );
}

function Finish({ areas, work, onClose, onBack }: { areas: HuntAreaRow[]; work: HabitatWorkRow[]; onClose: () => void; onBack: () => void }) {
  const ids = new Set(areas.map((a) => a.id));
  const acres = areas.reduce((t, a) => t + (a.acres ?? 0), 0);
  const stands = areas.reduce((t, a) => t + standCount(a), 0);
  const prep = work.filter((w) => w.area_id && ids.has(w.area_id) && w.status === "planned").length;
  const left = setupSteps(areas).filter((s) => !s.done);
  const next = [
    ["visibility", "Scout a field", "Tap Scout on a field card in the evening: doves seen and whether they're feeding or loafing.", null],
    ["map", "See them on the Covey map", "Fields and stand pins sit with your parcels, courses and coveys.", "/map"],
    ["group_add", "Invite your hunters", "Members see the fields and stands and can scout; owners and managers change them.", "/manage#team"],
    ["help", "How dove fields work", "Help & FAQ.", "/help#dove-fields"],
  ] as const;
  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-6">
      <div className="flex items-center gap-2">
        <Icon name="check_circle" fill className="text-2xl text-forest" />
        <h1 className="h-page flex-1">{left.length ? "Saved so far" : "Dove fields are set up"}</h1>
      </div>
      <section className="card grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
        {(
          [
            [areas.length, areas.length === 1 ? "field" : "fields"],
            [+acres.toFixed(1), "acres"],
            [stands, stands === 1 ? "stand" : "stands"],
            [prep, "prep jobs planned"],
          ] as const
        ).map(([n, label]) => (
          <div key={label}>
            <div className="font-display text-2xl text-forest-dark">{n}</div>
            <div className="text-xs text-bark">{label}</div>
          </div>
        ))}
      </section>
      {left.length > 0 && (
        <p className="rounded-xl bg-[#fdf3d0] p-3 text-sm text-[#5c4a12]">
          Still to do: {left.map((s) => s.label.toLowerCase()).join(", ")}. Home will remind you; or{" "}
          <button type="button" className="font-semibold underline" onClick={onBack}>
            go back now
          </button>
          .
        </p>
      )}
      <section className="card space-y-1">
        <h2 className="h-section">What&apos;s next</h2>
        <ul className="divide-y divide-line">
          {next.map(([icon, title, detail, href]) => {
            const body = (
              <>
                <Icon name={icon} className="mt-0.5 text-forest" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-semibold">{title}</span>
                  <span className="block text-bark">{detail}</span>
                </span>
                {href && <Icon name="chevron_right" className="text-bark" />}
              </>
            );
            return (
              <li key={title}>
                {href ? (
                  <Link href={href} className="flex items-start gap-3 py-2">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <button type="button" className="btn-primary w-full" onClick={onClose}>
        Go to the dove board <Icon name="arrow_forward" />
      </button>
    </div>
  );
}

/** A short "why this matters" note under each step, closed by default so the step stays quick. */
function Why({ children }: { children: React.ReactNode }) {
  return (
    <details className="group rounded-xl bg-sand px-3 py-2 text-xs text-bark">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-forest-dark">
        <Icon name="lightbulb" className="text-[16px]" /> Why this matters
        <Icon name="expand_more" className="ml-auto text-[16px] transition group-open:rotate-180" />
      </summary>
      <p className="mt-1.5 leading-relaxed">{children}</p>
    </details>
  );
}
