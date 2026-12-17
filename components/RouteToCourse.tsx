"use client";

import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { errorMessage } from "@/lib/data";
import type { BoundaryShape } from "@/lib/geo";
import { isLoop, routeOutline, STRIP_WIDTHS_FT } from "@/lib/routeCourse";
import { metersToMiles } from "@/lib/tracks";
import type { DogTrackRow } from "@/types/database";

/**
 * Hunt page: turn the hunter's recorded route into a course outline, a strip along the route
 * (feed trails) or the area inside it when the walk came back around. Managers only (courses are
 * theirs to change). The outline shows on the hunt map while choosing (onPreview).
 */
export default function RouteToCourse({
  routes,
  huntCourseId,
  onPreview,
}: {
  routes: DogTrackRow[];
  huntCourseId: string | null;
  onPreview: (shape: BoundaryShape | null) => void;
}) {
  const { sb, courses, reloadRoster } = useProperty();
  const huntCourse = courses.find((c) => c.id === huntCourseId);
  const [open, setOpen] = useState(false);
  const [routeId, setRouteId] = useState(routes[0]?.id ?? "");
  const route = routes.find((r) => r.id === routeId) ?? routes[0];
  const loop = useMemo(() => (route ? isLoop(route.points) : false), [route]);
  const [shapeKind, setShapeKind] = useState<"strip" | "loop">("strip");
  const [widthFt, setWidthFt] = useState(200);
  const [target, setTarget] = useState<string>(huntCourse ? huntCourse.id : "new");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const courseNameOut = target === "new" ? name.trim() : courses.find((c) => c.id === target)?.name ?? "";
  const outline = useMemo(
    () => (open && route ? routeOutline(route.points, shapeKind === "loop" && loop ? "loop" : "strip", widthFt, courseNameOut || "Course") : null),
    [open, route, shapeKind, loop, widthFt, courseNameOut],
  );

  useEffect(() => {
    onPreview(outline?.shape ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outline]);
  useEffect(() => () => onPreview(null), [onPreview]);

  if (!route) return null;

  async function save() {
    if (!outline) return;
    const existing = courses.find((c) => c.id === target);
    if (target === "new" && !name.trim()) return setError("Name the new course.");
    if (existing?.boundary?.length && !confirm(`Replace ${existing.name}'s outline with this one?`)) return;
    setBusy(true);
    setError(null);
    try {
      const acres = +outline.acres.toFixed(1);
      if (existing) {
        const { data, error } = await sb.from("courses").update({ boundary: [outline.shape], acres }).eq("id", existing.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Only an owner or manager can change courses.");
      } else {
        const { error } = await sb.from("courses").insert({ property_id: route.property_id, name: name.trim(), boundary: [outline.shape], acres });
        if (error) throw error;
      }
      await reloadRoster();
      setDone(`${courseNameOut} is on the map: ${acres} acres.`);
      setOpen(false);
    } catch (e) {
      setError(/fetch|network|load failed/i.test(errorMessage(e)) ? "No signal right now. Try again when you're back in range." : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card mt-4 space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="h-section flex-1">
          <Icon name="route" className="text-forest" /> Make this a course
        </h2>
        <button type="button" className={open ? "btn-secondary min-h-0 px-3 py-1.5 text-sm" : "btn-primary min-h-0 px-3 py-1.5 text-sm"} onClick={() => (setOpen((v) => !v), setDone(null), setError(null))}>
          {open ? "Cancel" : "Start"}
        </button>
      </div>
      {done && (
        <p className="flex items-center gap-2 rounded-xl bg-forest-light p-2 text-sm text-forest-dark">
          <Icon name="check_circle" /> {done}
        </p>
      )}
      {!open ? (
        !done && <p className="text-sm text-bark">Outline a course from the route you walked: a strip along it (feed trails, field edges), or the area inside it if you came back around.</p>
      ) : (
        <>
          {routes.length > 1 && (
            <select className="input py-2 text-sm" aria-label="Route" value={route.id} onChange={(e) => setRouteId(e.target.value)}>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name || "Your route"} · {metersToMiles(r.distance_m ?? 0).toFixed(1)} mi
                </option>
              ))}
            </select>
          )}
          {loop && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`chip ${shapeKind === "strip" ? "chip-on" : ""}`} onClick={() => setShapeKind("strip")}>
                Strip along the route
              </button>
              <button type="button" className={`chip ${shapeKind === "loop" ? "chip-on" : ""}`} onClick={() => setShapeKind("loop")}>
                Everything inside the loop
              </button>
            </div>
          )}
          {(shapeKind === "strip" || !loop) && (
            <div>
              <span className="label">How wide a strip (total, both sides of the route)</span>
              <div className="flex flex-wrap gap-2">
                {STRIP_WIDTHS_FT.map((w) => (
                  <button key={w} type="button" className={`chip ${widthFt === w ? "chip-on" : ""}`} onClick={() => setWidthFt(w)}>
                    {w} ft
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <label className="label" htmlFor="rtc-target">
              Save as
            </label>
            <select id="rtc-target" className="input py-2 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
              {huntCourse && <option value={huntCourse.id}>Outline of {huntCourse.name}{huntCourse.boundary?.length ? " (replace)" : ""}</option>}
              <option value="new">A new course</option>
              {courses
                .filter((c) => c.id !== huntCourse?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    Outline of {c.name}
                    {c.boundary?.length ? " (replace)" : ""}
                  </option>
                ))}
            </select>
            {target === "new" && <input className="input mt-2" placeholder="Course name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New course name" />}
          </div>
          <p className="text-sm text-bark">
            {outline ? <>Shown on the map above (green, dashed): about <strong className="text-ink">{outline.acres.toFixed(1)} acres</strong>.</> : "This route is too short to outline."}{" "}
            You can adjust it later in Manage → Courses → Draw outline.
          </p>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button type="button" className="btn-primary w-full" disabled={busy || !outline} onClick={save}>
            <Icon name="save" /> {busy ? "Saving…" : "Save outline"}
          </button>
        </>
      )}
    </section>
  );
}
