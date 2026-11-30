"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/data";
import { timeLeft, untilLabel, type SupportSessionRow } from "@/lib/support";
import Icon from "./Icon";
import { useProperty } from "./PropertyProvider";

/**
 * Tells the property's owner and managers when CoveyTracker support can make changes to their
 * property, and lets them end it. Shown on Home and in Manage → Team.
 */
export default function SupportAccessNotice({ compact = false }: { compact?: boolean }) {
  const { sb, property, canManage, support } = useProperty();
  const [rows, setRows] = useState<SupportSessionRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManage || support) return setRows([]);
    const { data, error } = await sb
      .from("support_sessions")
      .select("*")
      .eq("property_id", property.id)
      .is("ended_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("started_at", { ascending: false });
    // Before the support-access database update the table doesn't exist: show nothing.
    setRows(error ? [] : ((data ?? []) as SupportSessionRow[]));
  }, [sb, property.id, canManage, support]);

  useEffect(() => {
    load();
  }, [load]);

  async function end(id: string) {
    setBusy(id);
    setError(null);
    const { error } = await sb.rpc("end_support", { p_session: id });
    setBusy(null);
    if (error) return setError(errorMessage(error));
    load();
  }

  if (rows.length === 0) return null;
  const s = rows[0];
  return (
    <section className={`rounded-2xl border border-covey/40 bg-covey/10 p-4 text-sm ${compact ? "" : "card"}`} role="status">
      <div className="flex items-start gap-2">
        <Icon name="support_agent" className="mt-0.5 text-covey" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-ink">CoveyTracker support can make changes to {property.name}</p>
          <p className="text-bark">
            Until {untilLabel(s.expires_at)} ({timeLeft(s.expires_at, Date.now())}). Support can update records like a manager, but can&apos;t delete the
            property or change its owner.
            {s.reason ? ` Reason: ${s.reason}` : ""}
          </p>
          {error && <p className="text-red-700">{error}</p>}
        </div>
        <button type="button" className="btn-secondary min-h-0 shrink-0 px-3 py-1.5 text-sm" disabled={busy === s.id} onClick={() => end(s.id)}>
          {busy === s.id ? "Ending…" : "End access"}
        </button>
      </div>
    </section>
  );
}
