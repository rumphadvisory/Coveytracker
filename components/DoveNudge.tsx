"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";
import { useHuntAreas } from "./useCounts";
import { doveNudge } from "@/lib/huntAreas";
import { todayISO } from "@/lib/seasons";

const KEY = (id: string, pid: string) => `coveytracker:nudge-dismissed:${pid}:${id}`;

/** One seasonal dove card on Home: start setup (spring/summer), finish it, or scout before the opener. Dismissed per season. */
export default function DoveNudge() {
  const { property, canManage } = useProperty();
  const { areas } = useHuntAreas("dove_field");
  const nudge = areas ? doveNudge({ areas, today: todayISO(), game: property.game, canManage }) : null;
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(!!nudge && !!localStorage.getItem(KEY(nudge.id, property.id)));
    } catch {
      setHidden(false);
    }
  }, [nudge?.id, property.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!nudge || hidden) return null;
  return (
    <section className="card flex items-start gap-3 border-l-4 border-l-[#e0a800]">
      <Icon name={nudge.icon} className="mt-0.5 text-2xl text-[#8a6d1f]" />
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <h2 className="font-semibold">{nudge.title}</h2>
          <p className="text-sm text-bark">{nudge.detail}</p>
        </div>
        <Link href={nudge.href} className="btn-primary w-full text-sm sm:w-auto">
          {nudge.cta} <Icon name="arrow_forward" />
        </Link>
      </div>
      <button
        type="button"
        className="p-1 text-bark"
        aria-label="Not now"
        onClick={() => {
          try {
            localStorage.setItem(KEY(nudge.id, property.id), new Date().toISOString());
          } catch {}
          setHidden(true);
        }}
      >
        <Icon name="close" className="text-[20px]" />
      </button>
    </section>
  );
}
