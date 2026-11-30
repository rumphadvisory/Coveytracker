"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { formatAcres } from "@/lib/areas";
import { errorMessage } from "@/lib/data";
import { PARCEL_STATUS, farmParcels, parcelKey, withParcelIds } from "@/lib/parcels";
import type { BoundaryShape, ParcelStatus } from "@/types/database";

const SQL = `alter table public.courses add column if not exists parcel_id text;
notify pgrst, 'reload schema';`;

/** Manage → Parcels: name and status of each parcel, add a parcel by name, and which parcel each course is on. */
export default function ParcelsManager() {
  const { sb, property, courses, canManage, isOwner, reloadMemberships, reloadRoster, switchProperty } = useProperty();
  const [splitting, setSplitting] = useState<string | null>(null);
  const [splitName, setSplitName] = useState("");
  const [splitDone, setSplitDone] = useState<{ id: string; name: string } | null>(null);
  const [shapes, setShapes] = useState<BoundaryShape[]>(property.boundary ?? []);
  const { parcels, unassigned } = useMemo(() => farmParcels(property.boundary, courses), [property.boundary, courses]);
  // Course → parcel key, starting from where each course sits today.
  const initial = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of parcels) for (const c of p.courses) m[c.id] = p.key;
    for (const c of unassigned) m[c.id] = "";
    return m;
  }, [parcels, unassigned]);
  const [assign, setAssign] = useState<Record<string, string>>(initial);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSql, setNeedsSql] = useState(false);

  useEffect(() => setShapes(property.boundary ?? []), [property.boundary]);
  useEffect(() => setAssign(initial), [initial]);

  // Keys stay fixed while names are edited: an older parcel without an id is keyed by its saved name, so keying by
  // the name being typed would remount the row on every keystroke (losing focus) and lose its acres and courses.
  const savedKeys = useMemo(() => (property.boundary ?? []).map((s, i) => parcelKey(s, i)), [property.boundary]);
  const keyOf = (s: BoundaryShape, i: number) => (!s.id && i < savedKeys.length ? savedKeys[i] : parcelKey(s, i));

  const dirty = JSON.stringify(shapes) !== JSON.stringify(property.boundary ?? []) || JSON.stringify(assign) !== JSON.stringify(initial);
  const edit = (i: number, patch: Partial<BoundaryShape>) => setShapes((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function save() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      // Every parcel gets a stable id; courses pointing at an old key (the name) follow it.
      const { boundary } = withParcelIds(shapes, () => crypto.randomUUID());
      const renamed: Record<string, string> = {};
      shapes.forEach((s, i) => {
        if (!s.id) renamed[keyOf(s, i)] = boundary[i].id as string;
      });
      const keyNow = (k: string) => renamed[k] ?? k;
      if (JSON.stringify(boundary) !== JSON.stringify(property.boundary ?? [])) {
        const { error } = await sb.from("properties").update({ boundary: boundary.length ? boundary : null }).eq("id", property.id);
        if (error) throw error;
      }
      for (const c of courses) {
        const want = assign[c.id] ? keyNow(assign[c.id]) : null;
        const had = c.parcel_id ?? null;
        if (want !== had && (want !== null || had !== null)) {
          const { error } = await sb.from("courses").update({ parcel_id: want }).eq("id", c.id);
          if (error) {
            if (/parcel_id/.test(error.message)) setNeedsSql(true);
            throw error;
          }
        }
      }
      await Promise.all([reloadMemberships(), reloadRoster()]);
      setMsg("Parcels saved.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function split(key: string) {
    const p = parcels.find((x) => x.key === key);
    if (!p) return;
    const name = splitName.trim() || p.name;
    if (
      !confirm(
        `Split "${p.name}" off into its own property, "${name}"?\n\nIts ${p.courses.length} course${p.courses.length === 1 ? "" : "s"}, the hunts on them, and the marks, scouting and covey counts on those courses or inside its outline move to the new property. Dogs stay with their owner: the hunts keep each dog's record, and the new property can see the dogs that hunted there.\n\nYou'll own the new property and can invite the new owner and hand it over in its Team section.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { data, error } = await sb.rpc("split_parcel", { p_property: property.id, p_parcel: key, p_name: name, p_courses: p.courses.map((c) => c.id) });
    setBusy(false);
    if (error) return setError(/split_parcel|schema cache/i.test(error.message) ? "Splitting needs the parcels database update." : errorMessage(error));
    setSplitting(null);
    setSplitName("");
    setSplitDone({ id: data as unknown as string, name });
    await Promise.all([reloadMemberships(), reloadRoster()]);
  }

  function addParcel() {
    const name = newName.trim();
    if (!name) return;
    setShapes((s) => [...s, { id: crypto.randomUUID(), name, status: "development", rings: [] }]);
    setNewName("");
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-bark">
        A farm can have several parcels (for example Cabin Property and Sand Road), each with its own courses. Outline
        parcels on{" "}
        <Link href="/boundaries" className="font-semibold text-forest underline">
          Boundaries
        </Link>{" "}
        or tap <strong>Draw outline</strong> on a parcel below.
      </p>
      {shapes.length === 0 && <p className="text-sm text-bark">No parcels yet.</p>}
      <ul className="space-y-2">
        {shapes.map((s, i) => {
          const key = keyOf(s, i);
          const p = parcels.find((x) => x.key === key);
          return (
            <li key={key} className="rounded-xl border border-line p-3">
              <div className="flex gap-2">
                <input
                  className="input min-w-0 flex-1 py-1.5 text-sm"
                  aria-label="Parcel name"
                  value={s.name}
                  disabled={!canManage}
                  onChange={(e) => edit(i, { name: e.target.value })}
                />
                <select
                  className="input w-[8.5rem] shrink-0 py-1.5 text-xs"
                  aria-label={`Status of ${s.name}`}
                  value={s.status ?? "active"}
                  disabled={!canManage}
                  onChange={(e) => edit(i, { status: e.target.value as ParcelStatus })}
                >
                  {(Object.keys(PARCEL_STATUS) as ParcelStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {PARCEL_STATUS[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-bark">
                <span className="flex-1">
                  {s.rings?.[0]?.length ? formatAcres(p?.acres ?? 0) : "Not outlined yet"} · {p?.courses.length ?? 0} course
                  {(p?.courses.length ?? 0) === 1 ? "" : "s"}
                </span>
                {canManage && !dirty && (
                  <Link href={`/boundaries?parcel=${encodeURIComponent(key)}`} className="font-semibold text-forest underline">
                    {s.rings?.[0]?.length ? "Redraw outline" : "Draw outline"}
                  </Link>
                )}
                {canManage && !dirty && (
                  <Link href={`/boundaries?addCourse=${encodeURIComponent(key)}`} className="font-semibold text-forest underline">
                    Add a course
                  </Link>
                )}
                {isOwner && shapes.length > 1 && !dirty && (
                  <button type="button" className="font-semibold text-forest underline" onClick={() => (setSplitting(splitting === key ? null : key), setSplitName(s.name))}>
                    Split off
                  </button>
                )}
              </div>
              {splitting === key && (
                <div className="mt-2 space-y-2 rounded-lg bg-sand p-2.5 text-xs">
                  <p>
                    Break <strong>{s.name}</strong> off into its own property (for example after an inheritance or a sale). Its courses, their
                    hunts, and the marks, scouting and counts on it move with it. Dogs stay with their owner. Counts with no course or location stay with the farm.
                  </p>
                  <label className="block">
                    <span className="label">New property name</span>
                    <input className="input py-1.5 text-sm" value={splitName} onChange={(e) => setSplitName(e.target.value)} />
                  </label>
                  <button type="button" className="btn-primary min-h-0 w-full py-2 text-sm" disabled={busy} onClick={() => split(key)}>
                    <Icon name="call_split" /> {busy ? "Splitting…" : `Split off ${s.name}`}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canManage && (
        <div className="flex gap-2">
          <input className="input flex-1 py-1.5 text-sm" placeholder="Add a parcel by name (outline it later)" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button type="button" className="btn-secondary min-h-0 px-3 py-1.5 text-sm" onClick={addParcel} disabled={!newName.trim()}>
            <Icon name="add" /> Add
          </button>
        </div>
      )}

      {courses.length > 0 && shapes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-sm font-semibold">Which parcel is each course on?</div>
          {courses.map((c) => (
            <div key={c.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <select
                className="input w-auto max-w-[55%] py-1 text-sm"
                aria-label={`Parcel for ${c.name}`}
                value={assign[c.id] ?? ""}
                disabled={!canManage}
                onChange={(e) => setAssign((a) => ({ ...a, [c.id]: e.target.value }))}
              >
                <option value="">No parcel</option>
                {shapes.map((s, i) => (
                  <option key={keyOf(s, i)} value={keyOf(s, i)}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <p className="text-xs text-bark">Courses drawn inside a parcel&apos;s outline are placed automatically.</p>
        </div>
      )}

      {splitDone && (
        <div className="rounded-xl bg-forest-light p-3 text-sm text-forest-dark">
          <p>
            <strong>{splitDone.name}</strong> is now its own property, owned by you. To hand it over, open it, invite the new owner in Team, then
            tap the key next to their name.
          </p>
          <button type="button" className="mt-2 font-semibold underline" onClick={() => switchProperty(splitDone.id)}>
            Open {splitDone.name}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {needsSql && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">One-time database update needed</p>
          <pre className="whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-xs text-ink">{SQL}</pre>
        </div>
      )}
      {msg && !dirty && <p className="text-sm text-forest">{msg}</p>}
      {dirty && shapes.some((s) => !s.rings?.[0]?.length) && <p className="text-xs text-bark">Save parcels, then tap Draw outline on each one to put it on the map.</p>}
      {canManage && dirty && (
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save parcels"}
        </button>
      )}
    </div>
  );
}
