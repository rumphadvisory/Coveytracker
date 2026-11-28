"use client";

import { useMemo, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { errorMessage } from "@/lib/data";
import { STATE_OPTIONS, STATES, effectiveSeason, stateAt, suggestSeason, type SeasonType } from "@/lib/regulations";
import type { HuntingSeason } from "@/types/database";

const SQL = `alter table public.properties add column if not exists hunting_season jsonb;
notify pgrst, 'reload schema';`;

const fmt = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Pick the property's state and season type, see the suggested dates with their source, confirm. */
export default function SeasonSettings({ season, onSaved }: { season: string; onSaved?: () => void }) {
  const { sb, property, canManage, reloadMemberships } = useProperty();
  const saved = property.hunting_season ?? null;
  const detected = useMemo(() => (property.lat != null && property.lng != null ? stateAt(property.lat, property.lng) : null), [property.lat, property.lng]);
  const eff = effectiveSeason(saved, season, detected);
  const [state, setState] = useState<string>(eff.state ?? "");
  const [type, setType] = useState<SeasonType>(eff.type);
  const preset = suggestSeason(state || null, type, season);
  const [start, setStart] = useState(eff.start);
  const [end, setEnd] = useState(eff.end);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSql, setNeedsSql] = useState(false);
  const [done, setDone] = useState(false);

  function choose(nextState: string, nextType: SeasonType) {
    setState(nextState);
    setType(nextType);
    const p = suggestSeason(nextState || null, nextType, season);
    if (p) {
      setStart(p.start);
      setEnd(p.end);
    }
  }

  async function save() {
    if (!start || !end || end < start) return setError("Check the dates: the season has to end after it starts.");
    setBusy(true);
    setError(null);
    const value: HuntingSeason = { season, state: state || null, type, start, end, confirmedAt: new Date().toISOString() };
    const { data, error } = await sb.from("properties").update({ hunting_season: value }).eq("id", property.id).select("id");
    setBusy(false);
    if (error) {
      if (/hunting_season/.test(error.message)) setNeedsSql(true);
      return setError(errorMessage(error));
    }
    if (!data?.length) return setError("Nothing was saved. Only owners and managers can change season dates.");
    setDone(true);
    await reloadMemberships();
    onSaved?.();
  }

  const rules = state ? STATES[state] : undefined;
  const confirmed = eff.confirmed && saved?.start === start && saved?.end === end && saved?.type === type;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">State</span>
          <select className="input" value={state} onChange={(e) => choose(e.target.value, type)} disabled={!canManage}>
            <option value="">Choose…</option>
            {STATE_OPTIONS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
                {s.code === detected ? " (map)" : ""}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="label">Hunting</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-sand p-1 text-xs font-semibold">
            {(
              [
                ["wild", "Wild birds"],
                ["preserve", "Preserve"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                disabled={!canManage}
                onClick={() => choose(state, t)}
                className={`rounded-lg py-2 ${type === t ? "bg-white text-forest-dark shadow" : "text-bark"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {preset ? (
        <div className={`rounded-xl border p-3 text-sm ${preset.status === "official" ? "border-forest/30 bg-forest-light/40" : "border-amber-300 bg-amber-50"}`}>
          <div className="flex items-center gap-1.5 font-semibold">
            <Icon name={preset.status === "official" ? "verified" : "help"} className={preset.status === "official" ? "text-forest" : "text-amber-700"} />
            Suggested: {fmt(preset.start)} – {fmt(preset.end)}
            {preset.bag ? <span className="font-normal text-bark"> · {preset.bag} a day</span> : null}
          </div>
          {preset.note && <p className="mt-1 text-bark">{preset.note}</p>}
          <p className="mt-1 text-xs text-bark">
            {preset.status === "official" ? "From" : "Not final or from secondary sources. Confirm with"}{" "}
            <a href={preset.source} target="_blank" rel="noopener noreferrer" className="font-semibold text-forest underline">
              {rules?.agency ?? "the state agency"}
            </a>
            .
          </p>
        </div>
      ) : (
        <p className="rounded-xl bg-sand p-3 text-sm text-bark">
          {state
            ? type === "preserve"
              ? `No standard preserve season on file for ${STATES[state]?.name ?? "this state"}. Enter your preserve license dates.`
              : `No ${season} dates on file for this state yet. Enter them from the state's regulations.`
            : "Choose the state the property is in to see its quail season."}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Opens</span>
          <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} disabled={!canManage} />
        </label>
        <label className="block">
          <span className="label">Closes</span>
          <input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} disabled={!canManage} />
        </label>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {needsSql && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">One-time database update needed</p>
          <p>
            In Supabase, open <strong>SQL Editor → New query</strong>, paste these two lines and click <strong>Run</strong>:
          </p>
          <pre className="whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-xs text-ink">{SQL}</pre>
          <button type="button" className="btn-secondary min-h-0 py-1.5 text-xs" onClick={() => navigator.clipboard?.writeText(SQL).catch(() => {})}>
            <Icon name="content_copy" className="text-[16px]" /> Copy SQL
          </button>
        </div>
      )}
      {canManage ? (
        <button type="button" className="btn-primary w-full" onClick={save} disabled={busy || confirmed}>
          <Icon name={confirmed || done ? "check_circle" : "event_available"} />
          {confirmed ? `Confirmed for ${season}` : busy ? "Saving…" : `Confirm ${season} dates`}
        </button>
      ) : (
        <p className="text-xs text-bark">Owners and managers set the season dates.</p>
      )}
      <p className="text-xs text-bark">
        Dates drive the season countdown, the management calendar and harvest pacing. Always follow your state&apos;s current
        regulations and your preserve license.
      </p>
    </div>
  );
}
