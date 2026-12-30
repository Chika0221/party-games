import type { EventScreen } from "@/app/events/types";
import type { EventId } from "@/shared/types";

/** 全員の分布。同じくらいの記録の人数を、柱の高さで出す。 */
export function Spread({ plots, axis }: { plots: number[]; axis: EventScreen<EventId>["axis"] }) {
  const { min, max, bins, ticks } = axis;
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of plots) {
    const bin = Math.floor(((value - min) / (max - min)) * bins);
    counts[Math.min(bins - 1, Math.max(0, bin))] += 1;
  }
  const most = Math.max(...counts);
  return (
    <figure className="spread">
      <figcaption>全員の記録</figcaption>
      <div className="spread-bars">
        {counts.map((count, i) => (
          <span key={i} data-empty={count === 0}>
            {count > 0 && <b>{count}</b>}
            <i style={{ height: `${(count / most) * 82}%` }} />
          </span>
        ))}
      </div>
      <div className="spread-axis">
        {ticks.map(([at, label]) => <span key={label} style={{ left: `${((at - min) / (max - min)) * 100}%` }}>{label}</span>)}
      </div>
    </figure>
  );
}
