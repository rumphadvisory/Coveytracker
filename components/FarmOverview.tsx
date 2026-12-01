"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import type { MapArea } from "./MapView";
import { isHunterPlace } from "@/lib/places";
import { useProperty } from "./PropertyProvider";
import { courseColor, formatAcres } from "@/lib/areas";
import { totalAcres } from "@/lib/geo";
import { getPosition } from "@/lib/gps";
import {
  PARCEL_STATUS,
  farmParcels,
  onParcel,
  parcelAt,
  type Parcel,
} from "@/lib/parcels";
import { NOTE_CATEGORIES, isNoteCategory } from "@/lib/scouting";
import type { GpsMarkRow, HuntWithRuns } from "@/types/database";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full animate-pulse rounded-2xl bg-sand-dark" />
  ),
});

/**
 * The farm at a glance. Farms with more than one parcel get a map of every parcel (colored by
 * status), a parcel picker, and a parcel view that opens on the parcel you're standing in; a property
 * with one parcel (or none outlined) gets PropertyMap.
 */
export default function FarmOverview({
  hunts,
  marks,
  season,
}: {
  hunts: HuntWithRuns[];
  marks: GpsMarkRow[];
  season: string;
}) {
  const { property, courses, courseName, dogName } = useProperty();
  const { parcels, unassigned } = useMemo(
    () => farmParcels(property.boundary, courses),
    [property.boundary, courses],
  );
  const storeKey = `ct:parcel:${property.id}`;
  const [selected, setSelected] = useState<string | null>(null);
  const [here, setHere] = useState<string | null>(null);
  const asked = useRef(false);

  // Remember the last parcel picked on this device for this session.
  useEffect(() => {
    try {
      setSelected(sessionStorage.getItem(storeKey));
    } catch {}
  }, [storeKey]);
  const pick = (key: string | null) => {
    setSelected(key);
    try {
      if (key) sessionStorage.setItem(storeKey, key);
      else sessionStorage.removeItem(storeKey);
    } catch {}
  };

  // Standing on a parcel? Open on it.
  useEffect(() => {
    if (asked.current || parcels.length < 2) return;
    asked.current = true;
    getPosition()
      .then((f) => {
        const p = parcelAt(parcels, f.lat, f.lng);
        if (p) {
          setHere(p.key);
          setSelected((cur) => cur ?? p.key);
        }
      })
      .catch(() => {});
  }, [parcels]);

  if (parcels.length < 2)
    return (
      <PropertyMap parcel={parcels[0] ?? null} marks={marks} season={season} />
    );
  const sel = parcels.find((p) => p.key === selected) ?? null;

  const seasonHunts = hunts.filter((h) => h.season === season);
  const seasonMarks = marks.filter((m) => m.season === season);
  const statsFor = (p: Parcel) => {
    const ids = new Set(p.courses.map((c) => c.id));
    const ph = seasonHunts.filter((h) => h.course_id && ids.has(h.course_id));
    const pm = seasonMarks.filter(
      (m) => (m.course_id && ids.has(m.course_id)) || onParcel(p, m.lat, m.lng),
    );
    return {
      hunts: ph.length,
      coveysSeen: ph.reduce((a, h) => a + (h.total_coveys_seen ?? 0), 0),
      coveyMarks: pm.filter((m) => m.type === "covey").length,
      notes: pm.filter((m) => m.type === "scout"),
    };
  };

  const areas: MapArea[] = [
    ...parcels
      .filter((p) => p.hasOutline)
      .map((p) => ({
        id: `parcel:${p.key}`,
        label: `${p.name} · ${formatAcres(p.acres)}`,
        color: sel?.key === p.key ? "#ffffff" : PARCEL_STATUS[p.status].color,
        shapes: [p.shape],
        kind: "property" as const,
        showLabel: true,
        fillOpacity: sel ? (sel.key === p.key ? 0.12 : 0.02) : 0.1,
      })),
    ...courses
      .filter(
        (c) =>
          c.boundary?.length &&
          (!sel || sel.courses.some((x) => x.id === c.id)),
      )
      .map((c) => ({
        id: `course:${c.id}`,
        label: `${c.name} · ${formatAcres(totalAcres(c.boundary))}`,
        color: courseColor(courses, c.id),
        shapes: c.boundary!,
        kind: "course" as const,
      })),
  ];
  const shownMarks = seasonMarks.filter(
    (m) =>
      m.type === "covey" &&
      (!sel ||
        onParcel(sel, m.lat, m.lng) ||
        sel.courses.some((c) => c.id === m.course_id)),
  );
  const farmAcres = parcels.reduce((a, p) => a + p.acres, 0);

  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="map" className="text-forest" />
        <h2 className="h-section flex-1">{sel ? sel.name : "The farm"}</h2>
        {sel && (
          <button
            className="btn-ghost min-h-0 px-2 py-1 text-xs"
            onClick={() => pick(null)}
          >
            <Icon name="zoom_out_map" className="text-[16px]" /> Whole farm
          </button>
        )}
      </div>

      {here && (
        <p className="flex items-center gap-1.5 rounded-xl bg-forest-light px-3 py-2 text-sm text-forest-dark">
          <Icon name="where_to_vote" /> You&apos;re on{" "}
          <strong>{parcels.find((p) => p.key === here)?.name}</strong>
          {selected !== here && (
            <button
              className="ml-auto text-xs font-semibold underline"
              onClick={() => pick(here)}
            >
              Show it
            </button>
          )}
        </p>
      )}

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <button
          className={`chip shrink-0 ${!sel ? "chip-on" : ""}`}
          onClick={() => pick(null)}
        >
          Whole farm
        </button>
        {parcels.map((p) => (
          <button
            key={p.key}
            className={`chip shrink-0 ${sel?.key === p.key ? "chip-on" : ""}`}
            onClick={() => pick(p.key)}
          >
            <span
              className="h-2.5 w-2.5 rounded-full border border-black/10"
              style={{ background: PARCEL_STATUS[p.status].color }}
            />
            {p.name}
          </button>
        ))}
      </div>

      <MapView
        key={sel?.key ?? "farm"}
        className="h-[42vh] min-h-[260px]"
        marks={shownMarks}
        areas={areas}
        courseName={courseName}
        dogName={dogName}
        home={
          property.lat != null && property.lng != null
            ? { lat: property.lat, lng: property.lng }
            : null
        }
        showLegend={false}
        fitKey={`farm|${property.id}|${sel?.key ?? "all"}`}
        focus={
          sel?.hasOutline
            ? sel.shape.rings[0].map(
                ([lng, lat]) => [lat, lng] as [number, number],
              )
            : undefined
        }
        onMapClick={(lat, lng) => {
          const p = parcelAt(parcels, lat, lng);
          if (p) pick(p.key);
        }}
      />
      <p className="-mt-1 text-xs text-bark">
        Tap a parcel on the map or above. Orange dots: coveys this season.
      </p>

      {sel ? (
        <ParcelView p={sel} s={statsFor(sel)} />
      ) : (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-bark">
            <span>
              {parcels.length} parcels · {formatAcres(farmAcres)}
            </span>
            <span>This season</span>
          </div>
          {parcels.map((p) => {
            const s = statsFor(p);
            return (
              <button
                key={p.key}
                onClick={() => pick(p.key)}
                className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-sm hover:border-forest/40"
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-black/10"
                  style={{ background: PARCEL_STATUS[p.status].color }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block text-xs text-bark">
                    {PARCEL_STATUS[p.status].label}
                    {p.hasOutline
                      ? ` · ${formatAcres(p.acres)}`
                      : " · not outlined"}{" "}
                    · {p.courses.length} course
                    {p.courses.length === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="text-right text-xs text-bark">
                  {s.hunts} hunt{s.hunts === 1 ? "" : "s"}
                  <br />
                  {s.coveyMarks + s.coveysSeen > 0
                    ? `${Math.max(s.coveysSeen, s.coveyMarks)} coveys`
                    : "—"}
                </span>
              </button>
            );
          })}
          {unassigned.length > 0 && (
            <p className="text-xs text-amber-800">
              {unassigned.length} course
              {unassigned.length === 1 ? " isn't" : "s aren't"} on a parcel yet:{" "}
              <Link href="/manage#parcels" className="font-semibold underline">
                assign in Manage
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Home's map for a property with one parcel or none outlined yet: the outline, its courses and this
 * season's coveys, plus the next step (outline the property, add a course) when something's missing.
 */
function PropertyMap({
  parcel,
  marks,
  season,
}: {
  parcel: Parcel | null;
  marks: GpsMarkRow[];
  season: string;
}) {
  const { property, courses, courseName, dogName, canManage, readOnly } =
    useProperty();
  const outlined = !!parcel?.hasOutline;
  const drawn = courses.filter((c) => c.boundary?.length);
  const home =
    property.lat != null && property.lng != null
      ? { lat: property.lat, lng: property.lng }
      : null;
  const coveys = marks.filter((m) => m.season === season && m.type === "covey");
  const outlineHref = parcel
    ? `/boundaries?parcel=${encodeURIComponent(parcel.key)}`
    : "/boundaries";
  const canEdit = canManage && !readOnly;
  // Public land and leases: not yours to outline; the map is where you've found birds.
  const hunter = isHunterPlace(property);
  const areas: MapArea[] = [
    ...(outlined
      ? [
          {
            id: `parcel:${parcel!.key}`,
            label: `${parcel!.name} · ${formatAcres(parcel!.acres)}`,
            color: "#ffffff",
            shapes: [parcel!.shape],
            kind: "property" as const,
            showLabel: true,
            fillOpacity: 0.06,
          },
        ]
      : []),
    ...drawn.map((c) => ({
      id: `course:${c.id}`,
      label: `${c.name} · ${formatAcres(totalAcres(c.boundary))}`,
      color: courseColor(courses, c.id),
      shapes: c.boundary!,
      kind: "course" as const,
    })),
  ];

  // Nothing to put on a map yet: no location, outline or drawn course.
  if (!home && areas.length === 0 && coveys.length === 0) {
    return (
      <section className="card space-y-2">
        <h2 className="h-section flex items-center gap-2">
          <Icon name="map" className="text-forest" /> Put {property.name} on the
          map
        </h2>
        <p className="text-sm text-bark">
          {hunter ? (
            "Set where you hunt, and Home opens on your map with this season's coveys."
          ) : (
            <>
              Outline the property and its courses, and Home opens on your map
              with this season&apos;s coveys.
            </>
          )}
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {!hunter && (
              <Link
                href={outlineHref}
                className="btn-primary min-h-0 py-2 text-sm"
              >
                <Icon name="polyline" className="text-[18px]" /> Outline the
                property
              </Link>
            )}
            <Link href="/manage" className="btn-secondary min-h-0 py-2 text-sm">
              <Icon name="location_on" className="text-[18px]" /> Set its
              location
            </Link>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="map" className="text-forest" />
        <h2 className="h-section flex-1">
          {parcel?.name && parcel.name !== property.name
            ? parcel.name
            : hunter
              ? "Your spots"
              : "The property"}
        </h2>
        <Link href="/map" className="btn-ghost min-h-0 px-2 py-1 text-xs">
          <Icon name="layers" className="text-[16px]" /> Covey map
        </Link>
      </div>
      <MapView
        className="h-[42vh] min-h-[260px]"
        marks={coveys}
        areas={areas}
        courseName={courseName}
        dogName={dogName}
        home={home}
        showLegend={false}
        homeLabel={hunter ? "Center" : undefined}
        fitKey={`property|${property.id}|${outlined ? "outline" : "none"}|${drawn.length}`}
        focus={
          outlined
            ? parcel!.shape.rings[0].map(
                ([lng, lat]) => [lat, lng] as [number, number],
              )
            : undefined
        }
      />
      <p className="-mt-1 text-xs text-bark">
        {hunter ? (
          <>
            {coveys.length} covey{coveys.length === 1 ? "" : "s"} marked this
            season · private to you and your hunting group
          </>
        ) : (
          <>
            {outlined ? formatAcres(parcel!.acres) : "Not outlined yet"} ·{" "}
            {courses.length} course{courses.length === 1 ? "" : "s"}
            {courses.length > drawn.length
              ? ` (${courses.length - drawn.length} not drawn)`
              : ""}{" "}
            · {coveys.length} covey
            {coveys.length === 1 ? "" : "s"} this season
          </>
        )}
      </p>
      {canEdit &&
        !hunter &&
        (!outlined ||
          courses.length === 0 ||
          courses.length > drawn.length) && (
          <div className="flex flex-wrap gap-2">
            {!outlined && (
              <Link
                href={outlineHref}
                className="btn-primary min-h-0 py-2 text-sm"
              >
                <Icon name="polyline" className="text-[18px]" /> Outline the
                property
              </Link>
            )}
            {parcel &&
              (courses.length === 0 || courses.length > drawn.length) && (
                <Link
                  href={
                    courses.length === 0
                      ? `/boundaries?addCourse=${encodeURIComponent(parcel.key)}`
                      : "/courses"
                  }
                  className="btn-secondary min-h-0 py-2 text-sm"
                >
                  <Icon name="add_location_alt" className="text-[18px]" />{" "}
                  {courses.length === 0 ? "Add a course" : "Draw your courses"}
                </Link>
              )}
          </div>
        )}
    </section>
  );
}

function ParcelView({
  p,
  s,
}: {
  p: Parcel;
  s: {
    hunts: number;
    coveysSeen: number;
    coveyMarks: number;
    notes: GpsMarkRow[];
  };
}) {
  const byCat = new Map<string, number>();
  for (const n of s.notes) {
    const c = isNoteCategory(n.category) ? n.category : "other";
    byCat.set(c, (byCat.get(c) ?? 0) + 1);
  }
  const st = PARCEL_STATUS[p.status];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="pill" style={{ background: st.color }}>
          <Icon name={st.icon} className="text-[14px]" /> {st.label}
        </span>
        <span className="text-bark">
          {p.hasOutline ? formatAcres(p.acres) : "Not outlined yet"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-line p-2">
          <div className="font-display text-xl">{s.hunts}</div>
          <div className="text-[11px] text-bark">hunts this season</div>
        </div>
        <div className="rounded-xl border border-line p-2">
          <div className="font-display text-xl">
            {Math.max(s.coveysSeen, s.coveyMarks)}
          </div>
          <div className="text-[11px] text-bark">coveys</div>
        </div>
        <div className="rounded-xl border border-line p-2">
          <div className="font-display text-xl">{s.notes.length}</div>
          <div className="text-[11px] text-bark">habitat notes</div>
        </div>
      </div>
      <div className="text-sm">
        <div className="mb-1 font-semibold">Courses</div>
        {p.courses.length === 0 ? (
          <p className="text-bark">
            {p.status === "development"
              ? "Under development: scout it to find where the coveys are, then lay out courses."
              : "No courses on this parcel yet."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {p.courses.map((c) => (
              <li key={c.id} className="flex justify-between">
                <span>{c.name}</span>
                <span className="text-bark">
                  {c.boundary?.length
                    ? formatAcres(totalAcres(c.boundary))
                    : "not drawn"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {byCat.size > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[...byCat.entries()].map(([c, n]) => (
            <span
              key={c}
              className="pill"
              style={{
                background: `${NOTE_CATEGORIES[c as keyof typeof NOTE_CATEGORIES].color}33`,
              }}
            >
              {NOTE_CATEGORIES[c as keyof typeof NOTE_CATEGORIES].label} · {n}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Link href="/field" className="btn-primary min-h-0 px-2 py-2 text-xs">
          <Icon name="my_location" className="text-[16px]" /> Hunt
        </Link>
        <Link href="/scout" className="btn-secondary min-h-0 px-2 py-2 text-xs">
          <Icon name="explore" className="text-[16px]" /> Scout
        </Link>
        <Link
          href="/boundaries"
          className="btn-secondary min-h-0 px-2 py-2 text-xs"
        >
          <Icon name="polyline" className="text-[16px]" /> Outline
        </Link>
      </div>
    </div>
  );
}
