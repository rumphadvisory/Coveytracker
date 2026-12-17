"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { bagLimit, bagStatus } from "@/lib/bag";
import { errorMessage } from "@/lib/data";
import { enqueue, insertOp, isNetworkError, updateOp, SYNCED_EVENT, type Op } from "@/lib/outbox";
import { clearSession, contactsByDog, sessionHours, type FieldSession } from "@/lib/fieldSession";
import { localDateISO, seasonForDate, todayISO } from "@/lib/seasons";
import { fetchConditions, fetchPastConditions, huntWeatherFields } from "@/lib/weather";
import DogChipGrid from "./DogChipGrid";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { CourseSelect, ErrorNote, NumberField } from "./ui";
import { birdBreakdown, birdColumns, birdCountsOf, legacyBirds, type BirdCounts } from "@/lib/birds";
import type { HuntWithRuns } from "@/types/database";
import { thin, trackStats } from "@/lib/tracks";

export interface HuntForm {
  date: string;
  course_id: string;
  hours_spent: number;
  weather: string;
  temperature: string;
  wind: string;
  ground: string;
  barometric_pressure: string;
  comments: string;
  dogs: { dog_id: string; contacts: number; hours: number }[];
  coveys_pointed: number;
  coveys_shot: number;
  coveys_flushed: number;
  coveys_flushed_wild: number;
  birds_on_covey_rise: number;
  singles_shot: number;
  /** Birds in the bag by age and sex (lib/birds.ts maps them to the hunts columns). */
  adult_cocks: number;
  adult_hens: number;
  juv_cocks: number;
  juv_hens: number;
  juv_unsexed: number;
}

const STEPS = ["Basics", "Dogs", "Coveys", "Birds", "Review"] as const;
const GROUND = ["Dry", "Damp", "Wet", "Frost", "Muddy", "Burned"];

function blankForm(): HuntForm {
  return {
    date: todayISO(),
    course_id: "",
    hours_spent: 3,
    weather: "",
    temperature: "",
    wind: "",
    ground: "",
    barometric_pressure: "",
    comments: "",
    dogs: [],
    coveys_pointed: 0,
    coveys_shot: 0,
    coveys_flushed: 0,
    coveys_flushed_wild: 0,
    birds_on_covey_rise: 0,
    singles_shot: 0,
    adult_cocks: 0,
    adult_hens: 0,
    juv_cocks: 0,
    juv_hens: 0,
    juv_unsexed: 0,
  };
}

function formFromSession(s: FieldSession): HuntForm {
  const hours = sessionHours(s);
  const contacts = contactsByDog(s);
  const coveyMarks = s.marks.filter((m) => m.type === "covey").length;
  return {
    ...blankForm(),
    date: localDateISO(new Date(s.startedAt)),
    course_id: s.courseId,
    hours_spent: hours,
    ...(s.weather ?? {}),
    dogs: Object.entries(contacts).map(([dog_id, n]) => ({ dog_id, contacts: n, hours })),
    coveys_pointed: coveyMarks,
  };
}

/** A saved hunt back into the form (Edit hunt). Hunts from the old Birds screen get the age × sex split proposed. */
function formFromHunt(h: HuntWithRuns): HuntForm {
  const b = legacyBirds(h)?.counts ?? birdCountsOf(h);
  return {
    ...blankForm(),
    date: h.date,
    course_id: h.course_id ?? "",
    hours_spent: h.hours_spent ?? 0,
    weather: h.weather ?? "",
    temperature: h.temperature ?? "",
    wind: h.wind ?? "",
    ground: h.ground ?? "",
    barometric_pressure: h.barometric_pressure ?? "",
    comments: h.comments ?? "",
    dogs: h.dog_runs.map((r) => ({ dog_id: r.dog_id, contacts: r.contacts, hours: r.hours ?? h.hours_spent ?? 0 })),
    coveys_pointed: h.coveys_pointed,
    coveys_shot: h.coveys_shot,
    coveys_flushed: h.coveys_flushed,
    coveys_flushed_wild: h.coveys_flushed_wild,
    birds_on_covey_rise: h.birds_on_covey_rise,
    singles_shot: h.singles_shot,
    adult_cocks: b.adultCocks,
    adult_hens: b.adultHens,
    juv_cocks: b.juvCocks,
    juv_hens: b.juvHens,
    juv_unsexed: b.juvUnsexed,
  };
}

export default function HuntWizard({ session, editing }: { session?: FieldSession | null; editing?: HuntWithRuns | null }) {
  const { sb, property, activeDogs, dogName, courseName, courses } = useProperty();
  const router = useRouter();
  const legacy = useMemo(() => (editing ? legacyBirds(editing) : null), [editing]);
  // A hunt from the old Birds screen opens on Birds, since that's what needs checking.
  const [step, setStep] = useState(legacy ? 3 : 0);
  const [showUnsexed, setShowUnsexed] = useState(false);
  const [form, setForm] = useState<HuntForm>(() => (editing ? formFromHunt(editing) : session ? formFromSession(session) : blankForm()));
  const [weatherState, setWeatherState] = useState<"idle" | "loading" | "done" | "error">(
    session?.weather ? "done" : "idle",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof HuntForm>(k: K, v: HuntForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function loadWeather() {
    if (property.lat == null || property.lng == null) {
      setWeatherState("error");
      return;
    }
    setWeatherState("loading");
    try {
      // Today: conditions right now. An earlier date (a hunt logged afterward): that morning's weather at 8 AM.
      const today = todayISO();
      const c =
        form.date && form.date < today
          ? await fetchPastConditions(property.lat, property.lng, form.date, today)
          : await fetchConditions(property.lat, property.lng);
      setForm((f) => ({ ...f, ...huntWeatherFields(c) }));
      setWeatherState("done");
    } catch {
      setWeatherState("error");
    }
  }

  // Auto-fill weather when starting a fresh hunt for today.
  useEffect(() => {
    if (!editing && !session?.weather && form.date === todayISO() && !form.weather) loadWeather();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalCoveysSeen = form.coveys_pointed + form.coveys_flushed_wild;
  const birdCounts: BirdCounts = { adultCocks: form.adult_cocks, adultHens: form.adult_hens, juvCocks: form.juv_cocks, juvHens: form.juv_hens, juvUnsexed: form.juv_unsexed };
  const birds = birdBreakdown(birdCounts);
  const bag = useMemo(() => bagLimit(property, form.date || todayISO()), [property, form.date]);
  const bagged = bag ? bagStatus(birds.total, bag.limit) : null;
  const totalContacts = form.dogs.reduce((a, d) => a + d.contacts, 0);
  const season = seasonForDate(form.date);

  const toggleDog = (id: string) =>
    setForm((f) => ({
      ...f,
      dogs: f.dogs.some((d) => d.dog_id === id)
        ? f.dogs.filter((d) => d.dog_id !== id)
        : [...f.dogs, { dog_id: id, contacts: 0, hours: f.hours_spent }],
    }));

  const updateDog = (id: string, patch: Partial<HuntForm["dogs"][number]>) =>
    setForm((f) => ({ ...f, dogs: f.dogs.map((d) => (d.dog_id === id ? { ...d, ...patch } : d)) }));

  const stepValid = useMemo(() => {
    if (step === 0) return Boolean(form.date && form.course_id);
    return true;
  }, [step, form.date, form.course_id]);

  /** Edit hunt: straight to the server (needs signal), then the dog runs: changed, added, removed. */
  async function saveEdit(h: HuntWithRuns) {
    setSaving(true);
    setError(null);
    try {
      const { dogs, adult_cocks: _ac, adult_hens: _ah, juv_cocks: _jc, juv_hens: _jh, juv_unsexed: _ju, ...rest } = form;
      const { data, error: e1 } = await sb
        .from("hunts")
        .update({
          ...rest,
          ...birdColumns(birdCounts),
          // Sent even when 0, so a split can be cleared.
          juvenile_cocks: Math.max(0, Math.round(form.juv_cocks)),
          juvenile_hens: Math.max(0, Math.round(form.juv_hens)),
          season,
          course_id: form.course_id || null,
        })
        .eq("id", h.id)
        .select("id");
      if (e1) throw e1;
      if (!data?.length) throw new Error("Only a manager or the person who logged this hunt can change it.");
      const before = new Map(h.dog_runs.map((r) => [r.dog_id, r]));
      for (const d of dogs) {
        const r = before.get(d.dog_id);
        const res = r
          ? r.contacts !== d.contacts || r.hours !== d.hours
            ? await sb.from("dog_runs").update({ contacts: d.contacts, hours: d.hours }).eq("id", r.id)
            : null
          : await sb.from("dog_runs").insert({ id: crypto.randomUUID(), hunt_id: h.id, dog_id: d.dog_id, contacts: d.contacts, hours: d.hours });
        if (res?.error) throw res.error;
      }
      const gone = h.dog_runs.filter((r) => !dogs.some((d) => d.dog_id === r.dog_id)).map((r) => r.id);
      if (gone.length) {
        const { error: e2 } = await sb.from("dog_runs").delete().in("id", gone);
        if (e2) throw e2;
      }
      window.dispatchEvent(new CustomEvent(SYNCED_EVENT)); // screens refetch
      router.push(`/hunt?id=${h.id}`);
    } catch (e) {
      const err = e as { message: string; code?: string };
      setError(isNetworkError(err) ? "No signal right now. Changes to a hunt save when you're back in range; nothing was lost on this screen." : errorMessage(e));
      setSaving(false);
    }
  }

  function save() {
    if (editing) return void saveEdit(editing);
    setSaving(true);
    setError(null);
    try {
      // Saved on the phone first and uploaded in order by QueueSync, so this works with no signal:
      // the hunt, then its dog runs, then the field session's marks are pointed at it.
      const { dogs, adult_cocks: _ac, adult_hens: _ah, juv_cocks: _jc, juv_hens: _jh, juv_unsexed: _ju, ...rest } = form;
      const huntId = crypto.randomUUID();
      const ops: Op[] = [
        insertOp(property.id, "hunts", {
          ...rest,
          ...birdColumns(birdCounts),
          id: huntId,
          property_id: property.id,
          season,
          course_id: form.course_id || null,
        }),
        ...dogs.map((d) =>
          insertOp(property.id, "dog_runs", {
            id: crypto.randomUUID(),
            hunt_id: huntId,
            dog_id: d.dog_id,
            contacts: d.contacts,
            hours: d.hours,
          }),
        ),
      ];
      // The route walked in Field Mode becomes the hunter's track on the hunt map (dog_id null).
      const route = session?.route ?? [];
      if (route.length >= 2) {
        const points = thin(route);
        const st = trackStats(points);
        ops.push(
          insertOp(property.id, "dog_tracks", {
            id: crypto.randomUUID(),
            property_id: property.id,
            hunt_id: huntId,
            dog_id: null,
            name: "Hunter (Field Mode)",
            points,
            distance_m: Math.round(st.distanceM),
            duration_s: st.durationS,
            moving_s: st.movingS,
            started_at: st.startedAt ? new Date(st.startedAt * 1000).toISOString() : null,
            ended_at: st.endedAt ? new Date(st.endedAt * 1000).toISOString() : null,
          }),
        );
      }
      if (session?.marks.length) {
        ops.push(updateOp(property.id, "gps_marks", session.marks.map((m) => m.id), { hunt_id: huntId }));
      }
      enqueue(property.id, ...ops);
      if (session) clearSession(property.id);
      router.push("/hunts");
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  // Dogs that aren't active anymore but are on this hunt (e.g. from the field session).
  const chipDogs = [
    ...activeDogs,
    ...form.dogs
      .filter((d) => !activeDogs.some((a) => a.id === d.dog_id))
      .map((d) => ({ id: d.dog_id, name: dogName(d.dog_id), active: false, property_id: property.id, created_at: "" })),
  ];

  return (
    <div className="mx-auto max-w-2xl">
      {/* Step indicator */}
      <ol className="mb-4 grid grid-cols-5 gap-1">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              disabled={i > step && !stepValid}
              onClick={() => (i <= step || stepValid ? setStep(i) : null)}
              className="w-full text-left"
            >
              <div className={`h-1.5 rounded-full ${i <= step ? "bg-forest" : "bg-line"}`} />
              <div className={`mt-1 text-[11px] font-semibold ${i === step ? "text-forest" : "text-bark"}`}>
                {i + 1}. {s}
              </div>
            </button>
          </li>
        ))}
      </ol>

      {session && !editing && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-forest-light p-3 text-sm text-forest-dark">
          <Icon name="my_location" />
          From Field Mode: {session.marks.length} GPS mark{session.marks.length === 1 ? "" : "s"} will be attached to
          this hunt.
        </div>
      )}

      <ErrorNote error={error} />

      <div className="card space-y-4">
        {step === 0 && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="date">
                  Date
                </label>
                <input id="date" type="date" className="input" value={form.date} onChange={(e) => set("date", e.target.value)} />
                <div className="mt-1 text-xs text-bark">Season {season}</div>
              </div>
              <NumberField label="Hours" value={form.hours_spent} step={0.25} onChange={(n) => set("hours_spent", n)} />
            </div>
            <div>
              <label className="label" htmlFor="course">
                Course
              </label>
              <CourseSelect id="course" value={form.course_id} onChange={(v) => set("course_id", v)} required />
              {courses.length === 0 && <p className="mt-1 text-xs text-bark">Add courses in Manage first.</p>}
            </div>

            <div className="flex items-center justify-between">
              <span className="label mb-0">Conditions</span>
              <button type="button" className="btn-ghost min-h-0 py-1 text-xs" onClick={loadWeather}>
                <Icon name={weatherState === "loading" ? "progress_activity" : "refresh"} className={`text-[16px] ${weatherState === "loading" ? "animate-spin" : ""}`} />
                {weatherState === "done" ? "Refresh weather" : form.date && form.date < todayISO() ? "Fetch that morning's weather" : "Fetch weather"}
              </button>
            </div>
            {weatherState === "done" && form.date < todayISO() && (
              <p className="-mt-2 text-xs text-bark">Weather at 8 AM that morning, from the weather service&apos;s records. Adjust it if you remember different.</p>
            )}
            {weatherState === "error" && (
              <p className="-mt-2 text-xs text-amber-700">
                {property.lat == null ? "Set the property's GPS center in Manage to auto-fill weather." : "Couldn't fetch weather — enter it manually."}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["weather", "Weather"],
                  ["temperature", "Temperature"],
                  ["wind", "Wind"],
                  ["barometric_pressure", "Barometer"],
                ] as const
              ).map(([k, label]) => (
                <div key={k}>
                  <label className="label" htmlFor={k}>
                    {label}
                  </label>
                  <input id={k} className="input" value={form[k]} onChange={(e) => set(k, e.target.value)} />
                </div>
              ))}
            </div>
            <div>
              <span className="label">Ground</span>
              <div className="flex flex-wrap gap-2">
                {GROUND.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`chip ${form.ground === g ? "chip-on" : ""}`}
                    onClick={() => set("ground", form.ground === g ? "" : g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="comments">
                Comments
              </label>
              <textarea
                id="comments"
                rows={3}
                className="input"
                value={form.comments}
                onChange={(e) => set("comments", e.target.value)}
              />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <span className="label">Dogs hunted</span>
              <DogChipGrid dogs={chipDogs} selected={form.dogs.map((d) => d.dog_id)} onToggle={toggleDog} />
            </div>
            {form.dogs.length > 0 && (
              <div className="space-y-3">
                {form.dogs.map((d) => (
                  <div key={d.dog_id} className="rounded-xl border border-line p-3">
                    <div className="mb-2 flex items-center font-semibold">
                      <Icon name="pets" className="mr-1 text-[18px] text-contact" />
                      {dogName(d.dog_id)}
                      <button type="button" className="ml-auto text-bark" onClick={() => toggleDog(d.dog_id)} aria-label="Remove dog">
                        <Icon name="close" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <NumberField label="Contacts" value={d.contacts} onChange={(n) => updateDog(d.dog_id, { contacts: Math.round(n) })} />
                      <NumberField label="Hours" value={d.hours} step={0.25} onChange={(n) => updateDog(d.dog_id, { hours: n })} />
                    </div>
                  </div>
                ))}
                <div className="text-right text-sm text-bark">
                  Total contacts: <strong className="text-ink">{totalContacts}</strong>
                </div>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Pointed" value={form.coveys_pointed} onChange={(n) => set("coveys_pointed", Math.round(n))} />
              <NumberField label="Shot" value={form.coveys_shot} onChange={(n) => set("coveys_shot", Math.round(n))} />
              <NumberField label="Flushed" value={form.coveys_flushed} onChange={(n) => set("coveys_flushed", Math.round(n))} />
              <NumberField label="Flushed wild" value={form.coveys_flushed_wild} onChange={(n) => set("coveys_flushed_wild", Math.round(n))} />
            </div>
            <AutoCalc label="Total coveys seen" value={totalCoveysSeen} formula="pointed + flushed wild" />
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <h3 className="mb-1 font-semibold">Birds in the bag</h3>
              <p className="mb-3 text-xs text-bark">Each bird once: by its age, then cock or hen.</p>
              {legacy && (
                <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <div className="font-semibold">Entered on the old Birds screen</div>
                  <p className="mt-1">
                    It had {plural(legacy.card.cocks, "cock")} and {plural(legacy.card.hens, "hen")} for all birds, {legacy.card.juveniles} of them{" "}
                    {legacy.card.juveniles === 1 ? "a juvenile" : "juveniles"}.{" "}
                    {legacy.sure
                      ? "So they were all juveniles: they're filled in below. Check, then save."
                      : `So ${legacy.card.total - legacy.card.juveniles === 1 ? "1 was an adult" : `${legacy.card.total - legacy.card.juveniles} were adults`}. Fill in which were cocks and hens by age.`}
                  </p>
                  <div className={`mt-1 tabular-nums ${birds.cocks === legacy.card.cocks && birds.hens === legacy.card.hens && birds.total === legacy.card.total ? "text-forest-dark" : ""}`}>
                    Should come to: Cocks {legacy.card.cocks} · Hens {legacy.card.hens} · Total {legacy.card.total}
                    {birds.cocks === legacy.card.cocks && birds.hens === legacy.card.hens && birds.total === legacy.card.total ? " ✓" : ""}
                  </div>
                </div>
              )}
              <div className="space-y-3 rounded-xl border border-line bg-white p-3">
                <div>
                  <div className="mb-1 text-sm font-semibold text-forest-dark">Adults</div>
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField label="Cocks" value={form.adult_cocks} onChange={(n) => set("adult_cocks", Math.round(n))} />
                    <NumberField label="Hens" value={form.adult_hens} onChange={(n) => set("adult_hens", Math.round(n))} />
                  </div>
                </div>
                <div className="border-t border-line pt-3">
                  <div className="mb-1 text-sm font-semibold text-forest-dark">Juveniles</div>
                  <div className="grid grid-cols-2 gap-3">
                    <NumberField label="Cocks" value={form.juv_cocks} onChange={(n) => set("juv_cocks", Math.round(n))} />
                    <NumberField label="Hens" value={form.juv_hens} onChange={(n) => set("juv_hens", Math.round(n))} />
                  </div>
                  {form.juv_unsexed > 0 || showUnsexed ? (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <NumberField label="Sex not known" value={form.juv_unsexed} onChange={(n) => set("juv_unsexed", Math.round(n))} />
                    </div>
                  ) : (
                    <button type="button" className="mt-2 text-xs font-semibold text-forest underline" onClick={() => setShowUnsexed(true)}>
                      Couldn&apos;t tell cock from hen on a juvenile?
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-forest-light px-4 py-3 text-forest-dark">
              <div className="flex items-center justify-between">
                <div className="font-semibold">Total birds</div>
                <div className="font-display text-3xl tabular-nums">{birds.total}</div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-4 text-sm tabular-nums">
                <span>Adults {birds.adults}</span>
                <span>Juveniles {birds.juveniles}</span>
                <span>Cocks {birds.cocks}</span>
                <span>Hens {birds.hens}{birds.unsexed ? ` · ${birds.unsexed} not sexed` : ""}</span>
              </div>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Shooting</h3>
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Birds on covey rise" value={form.birds_on_covey_rise} onChange={(n) => set("birds_on_covey_rise", Math.round(n))} />
                <NumberField label="Singles shot" value={form.singles_shot} onChange={(n) => set("singles_shot", Math.round(n))} />
              </div>
            </div>
            {bag && bagged && (
              <p className={`rounded-xl border p-2 text-xs ${bagged.over ? "border-amber-300 bg-amber-50 text-amber-900" : "border-line bg-white text-bark"}`}>
                <Icon name="rule" className="mr-1 align-middle text-[16px]" />
                Daily bag limit in {bag.stateName}: {bag.limit} quail per hunter.{" "}
                {bagged.over
                  ? `${bagged.birds} birds is more than one hunter's limit. Fine if several guns shared the hunt; check the count otherwise.`
                  : bagged.atLimit
                    ? "That's a full limit for one hunter."
                    : bagged.birds > 0
                      ? `${bagged.left} left for one hunter.`
                      : ""}
              </p>
            )}
          </>
        )}

        {step === 4 && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            {(
              [
                ["Date", form.date],
                ["Season", season],
                ["Course", courseName(form.course_id)],
                ["Hours", form.hours_spent],
                ["Weather", form.weather || "—"],
                ["Temp", form.temperature || "—"],
                ["Wind", form.wind || "—"],
                ["Barometer", form.barometric_pressure || "—"],
                ["Ground", form.ground || "—"],
                ["Dogs", form.dogs.map((d) => `${dogName(d.dog_id)} (${d.contacts})`).join(", ") || "—"],
                ["Contacts", totalContacts],
                ["Pointed", form.coveys_pointed],
                ["Shot", form.coveys_shot],
                ["Flushed", form.coveys_flushed],
                ["Flushed wild", form.coveys_flushed_wild],
                ["Coveys seen", totalCoveysSeen],
                ["Birds on rise", form.birds_on_covey_rise],
                ["Singles shot", form.singles_shot],
                ["Adult cocks", form.adult_cocks],
                ["Adult hens", form.adult_hens],
                ["Juvenile cocks", form.juv_cocks],
                ["Juvenile hens", form.juv_hens],
                ...(form.juv_unsexed ? ([["Juveniles not sexed", form.juv_unsexed]] as const) : []),
                ["Total birds", `${birds.total} (${birds.adults} adult, ${birds.juveniles} juvenile)`],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="border-b border-line pb-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-bark">{k}</div>
                <div className="font-medium">{v}</div>
              </div>
            ))}
            {form.comments && (
              <div className="col-span-full">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-bark">Comments</div>
                <div className="whitespace-pre-wrap">{form.comments}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex gap-3">
        {step > 0 && (
          <button type="button" className="btn-secondary flex-1" onClick={() => setStep((s) => s - 1)}>
            <Icon name="arrow_back" /> Back
          </button>
        )}
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn-primary flex-1" disabled={!stepValid} onClick={() => setStep((s) => s + 1)}>
            Next <Icon name="arrow_forward" />
          </button>
        ) : (
          <button type="button" className="btn-primary flex-1" disabled={saving || !form.course_id} onClick={save}>
            <Icon name="save" /> {saving ? "Saving…" : editing ? "Save changes" : "Save hunt"}
          </button>
        )}
      </div>
    </div>
  );
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function AutoCalc({ label, value, formula }: { label: string; value: number; formula: string }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-forest-light px-4 py-3">
      <div>
        <div className="font-semibold text-forest-dark">{label}</div>
        <div className="text-xs text-forest-dark/70">Auto: {formula}</div>
      </div>
      <div className="font-display text-3xl tabular-nums text-forest-dark">{value}</div>
    </div>
  );
}
