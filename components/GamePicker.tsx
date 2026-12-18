"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { useHuntAreas } from "./useCounts";
import { GAME } from "@/lib/huntAreas";

/** "What do you hunt here?" chips: quail, dove, ducks, deer (ducks and deer are on the way). */
export default function GamePicker({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const soon = GAME.filter((g) => !g.ready && value.includes(g.id));
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="What do you hunt here?">
        {GAME.map((g) => {
          const on = value.includes(g.id);
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              className={`chip ${on ? "chip-on" : ""}`}
              onClick={() => onChange(on ? value.filter((x) => x !== g.id) : [...value, g.id])}
            >
              <Icon name={on ? "check" : g.icon} className="text-[16px]" /> {g.label}
            </button>
          );
        })}
      </div>
      {soon.length > 0 && (
        <p className="text-xs text-bark">
          {soon.map((g) => g.label).join(" and ")} tools are on the way. Marking {soon.length === 1 ? "it" : "them"} here tells us to build {soon.length === 1 ? "it" : "them"} for you; you can already log sightings under Other game.
        </p>
      )}
    </div>
  );
}

/** Manage → Place: the same chips, saved on tap. Turning on Dove offers its setup. */
export function PlaceGame() {
  const { sb, property, canManage, reloadMemberships } = useProperty();
  const [value, setValue] = useState<string[]>(property.game ?? ["quail"]);
  const [msg, setMsg] = useState<string | null>(null);
  const { areas } = useHuntAreas("dove_field");
  useEffect(() => setValue(property.game ?? ["quail"]), [property.game]);

  async function save(v: string[]) {
    const before = value;
    setValue(v);
    setMsg(null);
    const { error } = await sb.from("properties").update({ game: v }).eq("id", property.id);
    if (error) {
      setValue(before);
      return setMsg(/game/.test(error.message) ? "This needs a one-time database update (migration 20261227). Ask your CoveyTracker contact." : error.message);
    }
    reloadMemberships();
  }

  return (
    <div className="space-y-2 border-t border-line pt-3">
      <span className="label">What do you hunt here?</span>
      <GamePicker value={value} onChange={save} disabled={!canManage} />
      {msg && <p className="text-xs text-red-700">{msg}</p>}
      {value.includes("dove") && areas && !areas.length && canManage && (
        <Link href="/dove?setup=1" className="btn-secondary w-full text-sm">
          <Icon name="flutter_dash" /> Set up your dove fields <Icon name="arrow_forward" />
        </Link>
      )}
    </div>
  );
}
