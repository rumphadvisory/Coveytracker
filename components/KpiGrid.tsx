import { change, formatKpi, type Kpi } from "@/lib/report";

/** Key numbers with last year's value and a colored ▲▼ change. */
export default function KpiGrid({ kpis, columns = "grid-cols-2 sm:grid-cols-4" }: { kpis: Kpi[]; columns?: string }) {
  return (
    <div className={`grid gap-2 ${columns}`}>
      {kpis.map((k) => {
        const c = change(k);
        const good = c == null || k.higherIsBetter == null ? null : (c >= 0) === k.higherIsBetter;
        return (
          <div key={k.label} className="rounded-xl border border-line bg-white p-2.5">
            <div className="text-xs text-bark">{k.label}</div>
            <div className="font-display text-xl">{formatKpi(k.value, k.format)}</div>
            <div className="text-[11px] text-bark">
              {k.prior != null ? (
                <>
                  last yr {formatKpi(k.prior, k.format)}
                  {c != null && Math.abs(c) >= 0.005 && (
                    <span className={`ml-1 font-semibold ${good == null ? "text-bark" : good ? "text-forest" : "text-red-700"}`}>
                      {c >= 0 ? "▲" : "▼"} {Math.round(Math.abs(c) * 100)}%
                    </span>
                  )}
                </>
              ) : (
                "no data last yr"
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
