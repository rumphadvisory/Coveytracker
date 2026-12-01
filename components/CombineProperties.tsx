"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { errorMessage } from "@/lib/data";
import { placeKind } from "@/lib/places";

const SQL_HINT =
  "Combining needs a one-time database update (supabase/migrations/20261205000000_parcels_merge.sql).";

/** Fold another property you own into this one: it becomes a parcel, and all its records move over. */
export default function CombineProperties() {
  const {
    sb,
    property,
    memberships,
    isOwner,
    reloadMemberships,
    reloadRoster,
  } = useProperty();
  // Only the same kind of place combines: a WMA never folds into a plantation.
  const others = memberships.filter(
    (m) =>
      m.role === "owner" &&
      m.property.id !== property.id &&
      placeKind(m.property) === placeKind(property),
  );
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    if (!source) return;
    let live = true;
    (async () => {
      const count = async (
        table:
          | "courses"
          | "dogs"
          | "hunts"
          | "gps_marks"
          | "covey_counts"
          | "property_members",
      ) => {
        const { count } = await sb
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("property_id", source);
        return count ?? 0;
      };
      const [courses, dogs, hunts, marks, counts, team] = await Promise.all([
        count("courses"),
        count("dogs"),
        count("hunts"),
        count("gps_marks"),
        count("covey_counts"),
        count("property_members"),
      ]);
      if (live) setPreview({ courses, dogs, hunts, marks, counts, team });
    })();
    return () => {
      live = false;
    };
  }, [sb, source]);

  if (!isOwner || others.length === 0) return null;
  const src = others.find((m) => m.property.id === source)?.property;

  async function combine() {
    if (!src) return;
    if (
      !confirm(
        `Combine "${src.name}" into "${property.name}"?\n\n"${src.name}" becomes a parcel of ${property.name}. Its courses, dogs, hunts, marks, scouting, counts and team all move over, then "${src.name}" is removed as a separate property.\n\nIf it ever needs to be separate again (an inheritance, a sale), use Split off in Manage → Parcels.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { error } = await sb.rpc("merge_properties", {
      p_target: property.id,
      p_source: src.id,
    });
    setBusy(false);
    if (error)
      return setError(
        /merge_properties|schema cache/i.test(error.message)
          ? SQL_HINT
          : errorMessage(error),
      );
    setDone(`"${src.name}" is now a parcel of ${property.name}.`);
    setSource("");
    try {
      if (localStorage.getItem("coveytracker:default-property") === src.id)
        localStorage.setItem("coveytracker:default-property", property.id);
    } catch {}
    await Promise.all([reloadMemberships(), reloadRoster()]);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-bark">
        Set up a parcel as its own property? Combine it into{" "}
        <strong>{property.name}</strong> so the whole farm has one team, one
        season and one report, with each parcel and its courses inside.
      </p>
      <select
        className="input"
        value={source}
        onChange={(e) => setSource(e.target.value)}
        aria-label="Property to combine"
      >
        <option value="">Choose a property to combine…</option>
        {others.map((m) => (
          <option key={m.property.id} value={m.property.id}>
            {m.property.name}
          </option>
        ))}
      </select>
      {src && (
        <div className="rounded-xl bg-sand p-3 text-sm">
          <div className="font-semibold">Moves into {property.name}:</div>
          {preview ? (
            <p className="text-bark">
              {preview.courses} courses, {preview.dogs} dogs (same names are
              merged), {preview.hunts} hunts, {preview.marks} marks and scout
              notes, {preview.counts} covey counts and {preview.team} team
              member{preview.team === 1 ? "" : "s"}. Its outline becomes the
              &ldquo;{src.name}&rdquo; parcel.
            </p>
          ) : (
            <p className="text-bark">Counting…</p>
          )}
          <button
            type="button"
            className="btn-primary mt-2 w-full"
            disabled={busy}
            onClick={combine}
          >
            <Icon name="merge" />{" "}
            {busy ? "Combining…" : `Combine into ${property.name}`}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {done && <p className="text-sm text-forest">{done}</p>}
    </div>
  );
}
