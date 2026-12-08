"use client";

import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { useProperty } from "@/components/PropertyProvider";
import { useOutbox } from "@/components/QueueSync";
import { Empty, ErrorNote, Loading, OfflineNote, PageHeader } from "@/components/ui";
import { useBirdLedger } from "@/components/useCounts";
import { errorMessage } from "@/lib/data";
import { getPosition } from "@/lib/gps";
import { enqueue, insertOp, removeQueuedRow } from "@/lib/outbox";
import { placeKind } from "@/lib/places";
import {
  LICENSE_KINDS,
  PRESERVE_SPECIES,
  bandCount,
  bandsRequired,
  ledger,
  licenseYear,
  lotRemaining,
  lotsCsv,
  monthly,
  receiptText,
  registerCsv,
  releasesCsv,
  reportDue,
  speciesLabel,
  suggestLot,
  takenText,
  takenTotal,
  type LicenseKind,
  type PreserveInfo,
} from "@/lib/preserve";
import { stateAt, stateName } from "@/lib/regulations";
import { formatDate, todayISO } from "@/lib/seasons";
import { isReadOnlyError } from "@/lib/support";
import type { BirdLotRow, BirdReleaseRow, PreserveHunterRow } from "@/types/database";

type Tab = "overview" | "release" | "lots" | "hunters" | "license";
type Table = "bird_lots" | "bird_releases" | "preserve_hunters";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "overview", label: "Overview", icon: "dashboard" },
  { key: "release", label: "Release", icon: "flight_takeoff" },
  { key: "lots", label: "Received", icon: "inventory_2" },
  { key: "hunters", label: "Hunters", icon: "badge" },
  { key: "license", label: "License", icon: "verified" },
];

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

const intOrNull = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s))) || 0);
const textOrNull = (s: string) => (s.trim() ? s.trim() : null);

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BirdsPage() {
  const { sb, property, courses, courseName, canManage, reloadMemberships } = useProperty();
  const { flush } = useOutbox();
  const { lots, releases, register, error: loadError, offline, reload } = useBirdLedger();
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());

  const info: PreserveInfo = property.preserve ?? {};
  const state = (info.state || (property.lat != null && property.lng != null ? stateAt(property.lat, property.lng) : null) || "").toUpperCase();
  const today = todayISO();
  const year = licenseYear(state, today);
  const due = reportDue(state, year.end);
  const fileName = (what: string) => `${property.name.replace(/[^\w]+/g, "-")}-${what}-${year.label}.csv`;

  const live = <T extends { id: string }>(xs: T[] | null) => (xs ?? []).filter((x) => !removed.has(x.id));
  const allLots = live(lots);
  const allReleases = live(releases);
  const allRegister = live(register);
  const inYear = <T,>(xs: T[], date: (x: T) => string) => xs.filter((x) => date(x) >= year.start && date(x) <= year.end);

  const rows = useMemo(
    () => ledger(allLots, allReleases, allRegister, year.start, year.end),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lots, releases, register, removed, year.start, year.end],
  );

  function say(msg: string) {
    setFlash(msg);
    setTimeout(() => setFlash(null), 2600);
  }

  function save(table: Table, row: Record<string, unknown>, msg: string): boolean {
    setError(null);
    try {
      enqueue(property.id, insertOp(property.id, table, { id: crypto.randomUUID(), property_id: property.id, ...row }));
      flush();
      reload();
      say(msg);
      return true;
    } catch (e) {
      setError(isReadOnlyError(e) ? errorMessage(e) : `Couldn't save: ${errorMessage(e)}`);
      return false;
    }
  }

  async function remove(table: Table, id: string, what: string) {
    if (!confirm(`Delete ${what}?`)) return;
    if (!removeQueuedRow(property.id, id)) {
      const { data, error } = await sb.from(table).delete().eq("id", id).select("id");
      if (error) return setError(errorMessage(error));
      if (!data?.length) return setError("Only a manager or the person who entered it can delete this.");
    }
    setRemoved((r) => new Set(r).add(id));
  }

  if (placeKind(property) !== "preserve") {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Birds" icon="egg" />
        <Empty icon="storefront" title="For shooting preserves">
          The bird ledger (birds received, releases and the hunter register) is for places set up as a shooting preserve.
        </Empty>
      </div>
    );
  }

  const loading = lots === null || releases === null || register === null;

  return (
    <div className="mx-auto max-w-2xl pb-8">
      <PageHeader title="Birds" icon="egg" />
      <OfflineNote show={offline} />
      <ErrorNote error={error ?? (loadError && !offline ? `Couldn't load the bird ledger: ${loadError}` : null)} />
      {flash && (
        <div className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg print:hidden" role="status">
          {flash}
        </div>
      )}

      <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm ${tab === t.key ? "bg-forest text-white" : "bg-white text-bark ring-1 ring-line"}`}
          >
            <Icon name={t.icon} className="text-[18px]" />
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading />
      ) : tab === "overview" ? (
        <Overview
          rows={rows}
          year={year}
          state={state}
          info={info}
          due={due}
          months={monthly(allReleases, allRegister, year.start, year.end)}
          go={setTab}
          canManage={canManage}
          exports={{
            lots: () => download(fileName("birds-received"), lotsCsv(inYear(allLots, (l) => l.received_on))),
            releases: () => download(fileName("releases"), releasesCsv(inYear(allReleases, (r) => r.released_on), (id) => courseName(id))),
            register: () => download(fileName("hunter-register"), registerCsv(inYear(allRegister, (e) => e.date))),
          }}
        />
      ) : tab === "release" ? (
        <ReleaseTab
          lots={allLots}
          releases={allReleases}
          courses={courses}
          courseName={courseName}
          bands={bandsRequired(state)}
          save={save}
          remove={remove}
        />
      ) : tab === "lots" ? (
        <LotsTab lots={allLots} releases={allReleases} save={save} remove={remove} />
      ) : tab === "hunters" ? (
        <HuntersTab register={allRegister} place={{ name: property.name, preserve: { ...info, state } }} save={save} remove={remove} canManage={canManage} />
      ) : (
        <LicenseTab
          info={info}
          state={state}
          canManage={canManage}
          onSave={async (next) => {
            setError(null);
            const { error } = await sb.from("properties").update({ preserve: next }).eq("id", property.id);
            if (error) return setError(errorMessage(error));
            say("License saved");
            reloadMemberships();
          }}
        />
      )}
    </div>
  );
}

// ---------- Overview ----------

function Overview({
  rows,
  year,
  state,
  info,
  due,
  months,
  go,
  canManage,
  exports,
}: {
  rows: ReturnType<typeof ledger>;
  year: ReturnType<typeof licenseYear>;
  state: string;
  info: PreserveInfo;
  due: ReturnType<typeof reportDue>;
  months: ReturnType<typeof monthly>;
  go: (t: Tab) => void;
  canManage: boolean;
  exports: { lots: () => void; releases: () => void; register: () => void };
}) {
  const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-primary flex-col gap-0.5 py-3 text-sm" onClick={() => go("release")}>
          <Icon name="flight_takeoff" />
          Release
        </button>
        <button className="btn-secondary flex-col gap-0.5 py-3 text-sm" onClick={() => go("hunters")}>
          <Icon name="badge" />
          Add hunter
        </button>
        <button className="btn-secondary flex-col gap-0.5 py-3 text-sm" onClick={() => go("lots")}>
          <Icon name="inventory_2" />
          Birds in
        </button>
      </div>

      <section className="card">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg">License year {year.label}</h2>
          <span className="text-xs text-bark">
            {formatDate(year.start)} to {formatDate(year.end)}
            {state ? ` · ${stateName(state) || state}` : ""}
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-bark">No birds on the ledger this license year yet. Start with the birds you received.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-bark">
                  <th className="py-1 pr-2 font-normal">Species</th>
                  <th className="py-1 pr-2 text-right font-normal">In</th>
                  <th className="py-1 pr-2 text-right font-normal">Released</th>
                  <th className="py-1 pr-2 text-right font-normal">Taken</th>
                  <th className="py-1 pr-2 text-right font-normal">Recovery</th>
                  <th className="py-1 text-right font-normal">In pens</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.species} className="border-t border-line">
                    <td className="py-1.5 pr-2">{speciesLabel(r.species, true)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">
                      {r.received}
                      {r.losses ? <span className="text-xs text-bark"> −{r.losses}</span> : null}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{r.released}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{r.taken}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{r.recovery === null ? "—" : `${Math.round(r.recovery * 100)}%`}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{r.onHand}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-bark">
          In pens = everything received, less losses and releases. Recovery = birds taken ÷ birds released.
        </p>
      </section>

      {months.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-display text-lg">By month</h2>
          <ul className="divide-y divide-line text-sm">
            {months.map((m) => (
              <li key={m.month} className="flex justify-between py-1.5">
                <span>{monthName(m.month)}</span>
                <span className="tabular-nums text-bark">
                  {m.released} released · {m.taken} taken · {m.hunters} hunter{m.hunters === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card space-y-3">
        <h2 className="font-display text-lg">State records</h2>
        {due ? (
          <p className="text-sm">
            <Icon name="event" className="mr-1 align-middle text-[18px] text-forest" />
            {due.what}: <strong>{formatDate(due.due)}</strong>.
          </p>
        ) : (
          <p className="text-sm text-bark">
            {state ? `We don't have ${stateName(state) || state}'s report date on file yet.` : "Set your state on the License tab."} Check your license for
            when the annual report is due.
          </p>
        )}
        {!info.license_no && canManage && (
          <button className="btn-ghost px-0 text-sm text-forest" onClick={() => go("license")}>
            Add your preserve license number
          </button>
        )}
        <p className="text-sm text-bark">
          Your state&apos;s report is filled from these three records. Download them for this license year:
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <button className="btn-secondary text-sm" onClick={exports.lots}>
            <Icon name="download" className="text-[18px]" /> Birds received
          </button>
          <button className="btn-secondary text-sm" onClick={exports.releases}>
            <Icon name="download" className="text-[18px]" /> Release log
          </button>
          <button className="btn-secondary text-sm" onClick={exports.register}>
            <Icon name="download" className="text-[18px]" /> Hunter register
          </button>
        </div>
        <p className="text-xs text-bark">State report forms are coming. Rules change: confirm with your wildlife agency each season.</p>
      </section>
    </div>
  );
}

// ---------- Release ----------

function SpeciesSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {PRESERVE_SPECIES.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

type SaveFn = (table: Table, row: Record<string, unknown>, msg: string) => boolean;
type RemoveFn = (table: Table, id: string, what: string) => void;
type WithPending<T> = T & { _pending?: boolean };

function Pending({ show }: { show?: boolean }) {
  return show ? <span className="ml-1 rounded-full bg-sand-dark px-2 py-0.5 text-[11px] text-bark">Waiting to upload</span> : null;
}

function ReleaseTab({
  lots,
  releases,
  courses,
  courseName,
  bands,
  save,
  remove,
}: {
  lots: WithPending<BirdLotRow>[];
  releases: WithPending<BirdReleaseRow>[];
  courses: { id: string; name: string }[];
  courseName: (id: string | null) => string;
  bands: boolean;
  save: SaveFn;
  remove: RemoveFn;
}) {
  const [species, setSpecies] = useState(lots[0]?.species ?? "quail");
  const [count, setCount] = useState("");
  const [lotId, setLotId] = useState<string>("auto");
  const [courseId, setCourseId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [bandFrom, setBandFrom] = useState("");
  const [bandTo, setBandTo] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const speciesLots = lots.filter((l) => l.species === species);
  const suggested = suggestLot(lots, releases, species);
  const banded = bandCount(bandFrom, bandTo);
  const n = intOrNull(count) ?? 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (n < 1) return;
    setBusy(true);
    let lat: number | null = null;
    let lng: number | null = null;
    if (date === todayISO()) {
      try {
        const f = await withTimeout(getPosition(), 8000);
        lat = f.lat;
        lng = f.lng;
      } catch {
        // No fix: the release is still recorded, without a spot.
      }
    }
    const ok = save(
      "bird_releases",
      {
        released_on: date,
        released_at: date === todayISO() ? new Date().toISOString() : null,
        species,
        count: n,
        lot_id: lotId === "auto" ? suggested?.id ?? null : lotId || null,
        course_id: courseId || null,
        band_from: textOrNull(bandFrom),
        band_to: textOrNull(bandTo),
        lat,
        lng,
        notes: textOrNull(notes),
      },
      `${n} ${speciesLabel(species, true).toLowerCase()} released${lat !== null ? " · spot saved" : ""}`,
    );
    setBusy(false);
    if (ok) {
      setCount("");
      setBandFrom("");
      setBandTo("");
      setNotes("");
    }
  }

  return (
    <div className="space-y-4">
      <form className="card space-y-3" onSubmit={submit}>
        <h2 className="font-display text-lg">Release birds</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field id="rel-species" label="Species">
            <SpeciesSelect id="rel-species" value={species} onChange={setSpecies} />
          </Field>
          <Field id="rel-count" label="How many">
            <input id="rel-count" className="input" inputMode="numeric" type="number" min={1} max={10000} required value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="rel-course" label="Course">
            <select id="rel-course" className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Not on a course</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="rel-date" label="Date">
            <input id="rel-date" className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value || todayISO())} />
          </Field>
        </div>
        <Field id="rel-lot" label="From which birds received">
          <select id="rel-lot" className="input" value={lotId} onChange={(e) => setLotId(e.target.value)}>
            <option value="auto">{suggested ? `Oldest with birds left (${formatDate(suggested.received_on)})` : "Not tied to a lot"}</option>
            {speciesLots.map((l) => (
              <option key={l.id} value={l.id}>
                {formatDate(l.received_on)} · {l.supplier || (l.source === "raised" ? "Raised" : "Bought")} · {lotRemaining(l, releases)} left
              </option>
            ))}
            <option value="">Not tied to a lot</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="rel-band-from" label={`Band from${bands ? " (required here)" : ""}`}>
            <input id="rel-band-from" className="input" value={bandFrom} required={bands} onChange={(e) => setBandFrom(e.target.value)} />
          </Field>
          <Field id="rel-band-to" label="Band to">
            <input id="rel-band-to" className="input" value={bandTo} onChange={(e) => setBandTo(e.target.value)} />
          </Field>
        </div>
        {banded !== null && n > 0 && banded !== n && (
          <p className="text-xs text-amber-800">That band range covers {banded} birds; you entered {n}.</p>
        )}
        <Field id="rel-notes" label="Notes">
          <input id="rel-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Hunter party, field, pen" />
        </Field>
        <button className="btn-primary h-12 w-full" disabled={busy || n < 1}>
          <Icon name="flight_takeoff" /> {busy ? "Getting your spot…" : "Record release"}
        </button>
        <p className="text-xs text-bark">Today&apos;s releases save where you&apos;re standing. Works with no signal; it uploads later.</p>
      </form>

      <section>
        <h2 className="mb-2 font-display text-lg">Releases</h2>
        {releases.length === 0 ? (
          <p className="text-sm text-bark">None yet.</p>
        ) : (
          <ul className="card divide-y divide-line p-0">
            {releases.slice(0, 60).map((r) => (
              <li key={r.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div>
                    <strong>{r.count}</strong> {speciesLabel(r.species, true).toLowerCase()}
                    {r.course_id ? ` · ${courseName(r.course_id)}` : ""}
                    <Pending show={r._pending} />
                  </div>
                  <div className="text-xs text-bark">
                    {formatDate(r.released_on)}
                    {r.band_from ? ` · bands ${r.band_from}${r.band_to ? `–${r.band_to}` : ""}` : ""}
                    {r.lat !== null ? " · spot saved" : ""}
                    {r.notes ? ` · ${r.notes}` : ""}
                  </div>
                </div>
                <button className="btn-ghost min-h-0 p-1 text-bark" aria-label="Delete release" onClick={() => remove("bird_releases", r.id, `the ${formatDate(r.released_on)} release of ${r.count}`)}>
                  <Icon name="delete" className="text-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------- Birds received ----------

function LotsTab({ lots, releases, save, remove }: { lots: WithPending<BirdLotRow>[]; releases: BirdReleaseRow[]; save: SaveFn; remove: RemoveFn }) {
  const blank = {
    received_on: todayISO(),
    species: "quail",
    count: "",
    source: "bought" as "bought" | "raised",
    supplier: "",
    supplier_address: "",
    supplier_phone: "",
    supplier_license: "",
    npip_no: "",
    invoice_no: "",
    cost: "",
    losses: "",
    notes: "",
  };
  const [f, setF] = useState(blank);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  // Fill supplier details from the last lot from the same supplier.
  const suppliers = useMemo(() => {
    const m = new Map<string, BirdLotRow>();
    for (const l of [...lots].reverse()) if (l.supplier) m.set(l.supplier, l);
    return m;
  }, [lots]);

  function pickSupplier(name: string) {
    const prev = suppliers.get(name);
    setF((x) => ({
      ...x,
      supplier: name,
      ...(prev
        ? {
            supplier_address: x.supplier_address || prev.supplier_address || "",
            supplier_phone: x.supplier_phone || prev.supplier_phone || "",
            supplier_license: x.supplier_license || prev.supplier_license || "",
            npip_no: x.npip_no || prev.npip_no || "",
          }
        : {}),
    }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const count = intOrNull(f.count) ?? 0;
    if (count < 1) return;
    const ok = save(
      "bird_lots",
      {
        received_on: f.received_on,
        species: f.species,
        count,
        source: f.source,
        supplier: textOrNull(f.supplier),
        supplier_address: textOrNull(f.supplier_address),
        supplier_phone: textOrNull(f.supplier_phone),
        supplier_license: textOrNull(f.supplier_license),
        npip_no: textOrNull(f.npip_no),
        invoice_no: textOrNull(f.invoice_no),
        cost: f.cost.trim() ? Math.max(0, Number(f.cost)) || 0 : null,
        losses: intOrNull(f.losses) ?? 0,
        notes: textOrNull(f.notes),
      },
      `${count} ${speciesLabel(f.species, true).toLowerCase()} received`,
    );
    if (ok) setF({ ...blank, species: f.species, source: f.source });
  }

  return (
    <div className="space-y-4">
      <form className="card space-y-3" onSubmit={submit}>
        <h2 className="font-display text-lg">Birds received</h2>
        <p className="text-xs text-bark">States want to know where every bird came from: keep the supplier, their license and NPIP number with each lot.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field id="lot-species" label="Species">
            <SpeciesSelect id="lot-species" value={f.species} onChange={(v) => setF((x) => ({ ...x, species: v }))} />
          </Field>
          <Field id="lot-count" label="Birds">
            <input id="lot-count" className="input" type="number" inputMode="numeric" min={1} required value={f.count} onChange={set("count")} />
          </Field>
          <Field id="lot-date" label="Received">
            <input id="lot-date" className="input" type="date" max={todayISO()} value={f.received_on} onChange={set("received_on")} />
          </Field>
          <Field id="lot-source" label="Source">
            <select id="lot-source" className="input" value={f.source} onChange={set("source")}>
              <option value="bought">Bought</option>
              <option value="raised">Raised here</option>
            </select>
          </Field>
        </div>
        {f.source === "bought" && (
          <>
            <Field id="lot-supplier" label="Supplier">
              <input id="lot-supplier" className="input" list="lot-suppliers" value={f.supplier} onChange={(e) => pickSupplier(e.target.value)} />
              <datalist id="lot-suppliers">
                {[...suppliers.keys()].map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            <Field id="lot-address" label="Supplier address">
              <input id="lot-address" className="input" value={f.supplier_address} onChange={set("supplier_address")} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="lot-phone" label="Supplier phone">
                <input id="lot-phone" className="input" type="tel" value={f.supplier_phone} onChange={set("supplier_phone")} />
              </Field>
              <Field id="lot-license" label="Supplier license no.">
                <input id="lot-license" className="input" value={f.supplier_license} onChange={set("supplier_license")} />
              </Field>
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field id="lot-npip" label="NPIP no.">
            <input id="lot-npip" className="input" value={f.npip_no} onChange={set("npip_no")} />
          </Field>
          <Field id="lot-invoice" label="Invoice / certificate no.">
            <input id="lot-invoice" className="input" value={f.invoice_no} onChange={set("invoice_no")} />
          </Field>
          <Field id="lot-cost" label="Cost ($)">
            <input id="lot-cost" className="input" type="number" inputMode="decimal" min={0} step="0.01" value={f.cost} onChange={set("cost")} />
          </Field>
          <Field id="lot-losses" label="Died before release">
            <input id="lot-losses" className="input" type="number" inputMode="numeric" min={0} value={f.losses} onChange={set("losses")} />
          </Field>
        </div>
        <Field id="lot-notes" label="Notes">
          <input id="lot-notes" className="input" value={f.notes} onChange={set("notes")} />
        </Field>
        <button className="btn-primary h-12 w-full">
          <Icon name="inventory_2" /> Record birds received
        </button>
      </form>

      <section>
        <h2 className="mb-2 font-display text-lg">Received</h2>
        {lots.length === 0 ? (
          <p className="text-sm text-bark">None yet.</p>
        ) : (
          <ul className="card divide-y divide-line p-0">
            {lots.map((l) => (
              <li key={l.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div>
                    <strong>{l.count}</strong> {speciesLabel(l.species, true).toLowerCase()} · {l.supplier || (l.source === "raised" ? "raised here" : "bought")}
                    <Pending show={l._pending} />
                  </div>
                  <div className="text-xs text-bark">
                    {formatDate(l.received_on)} · {lotRemaining(l, releases)} left
                    {l.losses ? ` · ${l.losses} died` : ""}
                    {l.npip_no ? ` · NPIP ${l.npip_no}` : ""}
                    {l.invoice_no ? ` · #${l.invoice_no}` : ""}
                  </div>
                </div>
                <button className="btn-ghost min-h-0 p-1 text-bark" aria-label="Delete lot" onClick={() => remove("bird_lots", l.id, `the ${formatDate(l.received_on)} lot of ${l.count}`)}>
                  <Icon name="delete" className="text-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------- Hunter register ----------

function HuntersTab({
  register,
  place,
  save,
  remove,
  canManage,
}: {
  register: WithPending<PreserveHunterRow>[];
  place: { name: string; preserve: PreserveInfo };
  save: SaveFn;
  remove: RemoveFn;
  canManage: boolean;
}) {
  const blank = { date: todayISO(), name: "", address: "", phone: "", license_kind: "state" as LicenseKind, license_no: "", guide: "", notes: "" };
  const [f, setF] = useState(blank);
  const [taken, setTaken] = useState<Record<string, string>>({});
  const [receipt, setReceipt] = useState<{ text: string; phone: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Returning hunters: fill address, phone and license from their last visit.
  const known = useMemo(() => {
    const m = new Map<string, PreserveHunterRow>();
    for (const e of [...register].reverse()) m.set(e.name.trim().toLowerCase(), e);
    return m;
  }, [register]);

  function pickName(name: string) {
    const prev = known.get(name.trim().toLowerCase());
    setF((x) => ({
      ...x,
      name,
      ...(prev
        ? { address: x.address || prev.address || "", phone: x.phone || prev.phone || "", license_no: x.license_no || prev.license_no || "", license_kind: prev.license_kind }
        : {}),
    }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return;
    const birds: Record<string, number> = {};
    for (const [sp, v] of Object.entries(taken)) {
      const c = intOrNull(v);
      if (c) birds[sp] = Math.min(c, 999);
    }
    const row = {
      date: f.date,
      name: f.name.trim(),
      address: textOrNull(f.address),
      phone: textOrNull(f.phone),
      license_kind: f.license_kind,
      license_no: textOrNull(f.license_no),
      taken: birds,
      guide: textOrNull(f.guide),
      notes: textOrNull(f.notes),
    };
    if (save("preserve_hunters", row, `${row.name}: ${takenText(birds).toLowerCase()}`)) {
      setReceipt({ text: receiptText({ id: "", ...row }, place), phone: row.phone });
      setCopied(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      setF({ ...blank, date: f.date, guide: f.guide });
      setTaken({});
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      {receipt && (
        <section className="card space-y-2 border-forest/40 bg-forest-light/40">
          <h2 className="font-display text-lg">Harvest receipt</h2>
          <pre className="whitespace-pre-wrap font-sans text-sm">{receipt.text}</pre>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary text-sm" onClick={() => copy(receipt.text)}>
              <Icon name="content_copy" className="text-[18px]" /> {copied ? "Copied" : "Copy"}
            </button>
            {receipt.phone && (
              <a className="btn-secondary text-sm" href={`sms:${receipt.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(receipt.text)}`}>
                <Icon name="sms" className="text-[18px]" /> Text it
              </a>
            )}
            <button className="btn-ghost text-sm" onClick={() => setReceipt(null)}>
              Done
            </button>
          </div>
        </section>
      )}

      <form className="card space-y-3" onSubmit={submit}>
        <h2 className="font-display text-lg">Hunter register</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field id="h-name" label="Hunter's name">
            <input id="h-name" className="input" required list="h-known" autoComplete="off" value={f.name} onChange={(e) => pickName(e.target.value)} />
            <datalist id="h-known">
              {[...known.values()].map((k) => (
                <option key={k.id} value={k.name} />
              ))}
            </datalist>
          </Field>
          <Field id="h-date" label="Date">
            <input id="h-date" className="input" type="date" max={todayISO()} value={f.date} onChange={set("date")} />
          </Field>
        </div>
        <Field id="h-address" label="Address">
          <input id="h-address" className="input" autoComplete="off" value={f.address} onChange={set("address")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="h-phone" label="Phone (for the receipt)">
            <input id="h-phone" className="input" type="tel" autoComplete="off" value={f.phone} onChange={set("phone")} />
          </Field>
          <Field id="h-guide" label="Guide">
            <input id="h-guide" className="input" value={f.guide} onChange={set("guide")} />
          </Field>
          <Field id="h-lkind" label="License">
            <select id="h-lkind" className="input" value={f.license_kind} onChange={set("license_kind")}>
              {Object.entries(LICENSE_KINDS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="h-lno" label="License no.">
            <input id="h-lno" className="input" value={f.license_no} onChange={set("license_no")} />
          </Field>
        </div>
        <div>
          <div className="label">Birds taken</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {PRESERVE_SPECIES.map((s) => (
              <label key={s.id} className="text-xs text-bark">
                {s.short}
                <input
                  className="input mt-0.5"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={999}
                  value={taken[s.id] ?? ""}
                  onChange={(e) => setTaken((t) => ({ ...t, [s.id]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        </div>
        <Field id="h-notes" label="Notes">
          <input id="h-notes" className="input" value={f.notes} onChange={set("notes")} />
        </Field>
        <button className="btn-primary h-12 w-full" disabled={!f.name.trim()}>
          <Icon name="badge" /> Add to the register
        </button>
        <p className="text-xs text-bark">Names and addresses are visible to owners and managers only (and to whoever entered them).</p>
      </form>

      <section>
        <h2 className="mb-2 font-display text-lg">Register</h2>
        {register.length === 0 ? (
          <p className="text-sm text-bark">{canManage ? "No hunters on the register yet." : "Hunters you add show here."}</p>
        ) : (
          <ul className="card divide-y divide-line p-0">
            {register.slice(0, 100).map((e) => (
              <li key={e.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div>
                    <strong>{e.name}</strong> · {takenText(e.taken).toLowerCase()}
                    <Pending show={e._pending} />
                  </div>
                  <div className="text-xs text-bark">
                    {formatDate(e.date)}
                    {e.license_no ? ` · license ${e.license_no}` : ` · ${LICENSE_KINDS[e.license_kind] ?? e.license_kind}`}
                    {e.guide ? ` · with ${e.guide}` : ""}
                  </div>
                </div>
                <button
                  className="btn-ghost min-h-0 p-1 text-bark"
                  aria-label="Show receipt"
                  onClick={() => {
                    setReceipt({ text: receiptText(e, place), phone: e.phone });
                    setCopied(false);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Icon name="receipt_long" className="text-[18px]" />
                </button>
                <button className="btn-ghost min-h-0 p-1 text-bark" aria-label="Delete entry" onClick={() => remove("preserve_hunters", e.id, `${e.name}'s ${formatDate(e.date)} entry (${takenTotal(e)} birds)`)}>
                  <Icon name="delete" className="text-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------- License ----------

function LicenseTab({ info, state, canManage, onSave }: { info: PreserveInfo; state: string; canManage: boolean; onSave: (p: PreserveInfo) => Promise<void> }) {
  const [f, setF] = useState({
    state: info.state ?? state,
    license_no: info.license_no ?? "",
    type: info.type ?? "commercial",
    acres: info.acres != null ? String(info.acres) : "",
    expires_on: info.expires_on ?? "",
    notes: info.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const year = licenseYear(f.state, todayISO());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({
      state: textOrNull(f.state.toUpperCase().slice(0, 2)),
      license_no: textOrNull(f.license_no),
      type: f.type as PreserveInfo["type"],
      acres: f.acres.trim() ? Math.max(0, Number(f.acres)) || null : null,
      expires_on: f.expires_on || null,
      notes: textOrNull(f.notes),
    });
    setBusy(false);
  }

  return (
    <form className="card space-y-3" onSubmit={submit}>
      <h2 className="font-display text-lg">Preserve license</h2>
      <fieldset disabled={!canManage} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="lic-state" label="State">
            <input id="lic-state" className="input uppercase" maxLength={2} placeholder="VA" value={f.state} onChange={set("state")} />
          </Field>
          <Field id="lic-no" label="License no.">
            <input id="lic-no" className="input" value={f.license_no} onChange={set("license_no")} />
          </Field>
          <Field id="lic-type" label="Type">
            <select id="lic-type" className="input" value={f.type ?? "commercial"} onChange={set("type")}>
              <option value="commercial">Commercial (open to the public)</option>
              <option value="private">Private (members and guests)</option>
            </select>
          </Field>
          <Field id="lic-acres" label="Licensed acres">
            <input id="lic-acres" className="input" type="number" inputMode="decimal" min={0} value={f.acres} onChange={set("acres")} />
          </Field>
          <Field id="lic-exp" label="Expires">
            <input id="lic-exp" className="input" type="date" value={f.expires_on} onChange={set("expires_on")} />
          </Field>
        </div>
        <Field id="lic-notes" label="Notes">
          <input id="lic-notes" className="input" value={f.notes} onChange={set("notes")} placeholder="Release limits, conditions on the license" />
        </Field>
      </fieldset>
      <p className="text-xs text-bark">
        License year here runs {formatDate(year.start)} to {formatDate(year.end)}
        {bandsRequired(f.state) ? `. ${stateName(f.state.toUpperCase())} requires leg bands on released birds` : ""}.
      </p>
      {canManage ? (
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? "Saving…" : "Save license"}
        </button>
      ) : (
        <p className="text-sm text-bark">Only an owner or manager can change the license.</p>
      )}
    </form>
  );
}
