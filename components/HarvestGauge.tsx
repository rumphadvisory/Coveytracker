import { gaugeFill, pressureLabel, type HarvestLine, type Pressure } from "@/lib/harvest";

const COLORS: Record<Pressure, string> = {
  green: "#3d6e38",
  yellow: "#d99a1e",
  red: "#b42318",
  none: "#c9c0ae",
};

/** Harvest pressure bar: a full bar is the whole budget; the label and % say where the course stands. */
export default function HarvestGauge({ line }: { line: HarvestLine }) {
  return (
    <div>
      <div
        className="h-3 overflow-hidden rounded-full bg-sand-dark"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={line.used == null ? undefined : Math.round(line.used * 100)}
        aria-label="Share of harvest budget used"
      >
        <div className="h-full rounded-full transition-all" style={{ width: `${gaugeFill(line)}%`, background: COLORS[line.pressure] }} />
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span style={{ color: COLORS[line.pressure] }} className="font-semibold">
          {pressureLabel(line)}
        </span>
        <span className="text-bark">{line.used == null ? "—" : `${Math.round(line.used * 100)}% of budget`}</span>
      </div>
    </div>
  );
}
